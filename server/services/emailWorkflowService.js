import { z } from 'zod';
import { env } from '../config/env.js';
import {
  Application,
  Assignment,
  EmailDraft,
  EmailReply,
  Interview,
  Job,
  Resume
} from '../models/index.js';
import { sha256 } from '../utils/crypto.js';
import { logActivity } from '../utils/logger.js';
import { isValidEmail } from '../utils/sanitize.js';
import { getStartOfDayInTimezone } from '../utils/timezone.js';
import { geminiService } from './geminiService.js';
import {
  fetchRecentGmailReplies,
  reconcileGmailDelivery,
  sendEmailViaGmail,
  sendEmailViaSmtp
} from './gmailService.js';
import { getResumeBuffer } from './resumeStorageService.js';

const SendValidationSchema = z.object({
  recipientEmail: z.string().email(),
  subject: z.string().min(3).max(200),
  body: z.string().min(20).max(5000)
});

export function buildApplicationDedupeKey({ recipientEmail, companyName, roleTitle, jobId }) {
  const cleanRecipient = String(recipientEmail || '').trim().toLowerCase();
  const normCompany = String(companyName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const normRole = String(roleTitle || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleanRecipient) {
    return sha256(`email:${cleanRecipient}:${normCompany}:${normRole}`);
  }
  return sha256(`job:${String(jobId)}`);
}

export function computeDraftContentHash({ recipientEmail, subject, body, resumeId }) {
  return sha256(
    JSON.stringify({
      recipientEmail: String(recipientEmail || '').trim().toLowerCase(),
      subject: String(subject || '').trim(),
      body: String(body || '').trim(),
      resumeId: resumeId ? String(resumeId) : ''
    })
  );
}

/**
 * Resolves the best matching PDF résumé from persistent storage.
 */
export async function resolveResumeForJob(recommendedCategory, defaultResumeId = null) {
  if (recommendedCategory) {
    const byCategory = await Resume.findOne({ category: recommendedCategory });
    if (byCategory) return byCategory;
  }
  if (defaultResumeId) {
    const byId = await Resume.findById(defaultResumeId);
    if (byId) return byId;
  }
  const byDefault = await Resume.findOne({ isDefault: true });
  if (byDefault) return byDefault;
  return Resume.findOne({});
}

/**
 * Analyzes a job with Gemini and persists match fields.
 */
export async function analyzeJobWithAI({ job, profile, settings, gemini = geminiService }) {
  const resume = await resolveResumeForJob(null, settings?.defaultResumeId);
  const analysis = await gemini.analyzeJobMatch({
    job,
    profile,
    resumeSummary: resume?.extractedSummary || '',
    modelName: settings?.geminiModel
  });

  job.matchScore = analysis.matchScore;
  job.matchingSkills = analysis.matchingSkills;
  job.missingSkills = analysis.missingSkills;
  job.graduationEligibilityStatus = analysis.graduationEligibility;
  job.experienceEligibilityStatus = analysis.experienceEligibility;
  job.reasonsToApply = analysis.reasonsToApply;
  job.potentialConcerns = analysis.potentialConcerns;
  job.recommendedProjects = analysis.recommendedProjects;
  job.recommendedResumeCategory = analysis.recommendedResume;
  job.applicationPriority = analysis.applicationPriority;
  job.analyzedAt = new Date();
  if (job.status === 'NEW') {
    job.status = 'ANALYZED';
  }
  await job.save();

  return job;
}

/**
 * Creates a PENDING_APPROVAL email draft (or MANUAL_APPLICATION_REQUIRED if no verified email).
 * Never sends any email!
 */
export async function createEmailDraftForJob({
  job,
  profile,
  settings,
  userId,
  gemini = geminiService,
  forceRegenerate = false
}) {
  // Check existing non-rejected draft unless explicitly regenerating
  if (!forceRegenerate) {
    const existingDraft = await EmailDraft.findOne({
      jobId: job._id,
      isFollowUp: false,
      status: { $ne: 'REJECTED' }
    });
    if (existingDraft) {
      return { draft: existingDraft, alreadyExists: true };
    }
  }

  // Enforce daily draft cap
  const startOfDay = getStartOfDayInTimezone(new Date(), settings?.timezone);
  const todayDraftCount = await EmailDraft.countDocuments({
    createdAt: { $gte: startOfDay }
  });
  const maxDailyDrafts = settings?.maxDailyDrafts || env.maxDailyDrafts;
  if (todayDraftCount >= maxDailyDrafts && !forceRegenerate) {
    throw new Error(`Daily draft limit (${maxDailyDrafts}) reached`);
  }

  // Ensure job has been analyzed first
  if (job.matchScore === null || job.matchScore === undefined) {
    await analyzeJobWithAI({ job, profile, settings, gemini });
  }

  const resume = await resolveResumeForJob(
    job.recommendedResumeCategory,
    settings?.defaultResumeId
  );

  // If no verified recruitment email is published on the posting, mark MANUAL_APPLICATION_REQUIRED
  if (!job.publishedEmail || !isValidEmail(job.publishedEmail)) {
    const manualDraft = await EmailDraft.create({
      jobId: job._id,
      userId,
      recipientEmail: '',
      recipientName: job.recruiterName || 'Hiring Team',
      companyName: job.companyName,
      roleTitle: job.title,
      applyUrl: job.applyUrl,
      subject: `Manual Application Required: ${job.title} at ${job.companyName}`,
      body: `No verified recruitment email was published on this job posting.\nPlease apply directly using the official application link:\n${job.applyUrl}`,
      recommendedProjects: job.recommendedProjects || [],
      matchScore: job.matchScore || 0,
      resumeId: resume?._id || null,
      resumeName: resume?.name || '',
      status: 'MANUAL_APPLICATION_REQUIRED',
      sourceVerification: {
        sourceProvider: job.sourceProvider,
        sourceUrl: job.sourceUrl,
        emailVerifiedFromPosting: false
      }
    });
    job.status = 'MANUAL_APPLICATION_REQUIRED';
    await job.save();
    return { draft: manualDraft, manualRequired: true };
  }

  const generated = await gemini.generateApplicationEmail({
    job,
    profile,
    resumeSummary: resume?.extractedSummary || '',
    signature: settings?.emailSignature || '',
    modelName: settings?.geminiModel
  });

  const contentHash = computeDraftContentHash({
    recipientEmail: job.publishedEmail,
    subject: generated.subject,
    body: generated.body,
    resumeId: resume?._id
  });

  const draft = await EmailDraft.create({
    jobId: job._id,
    userId,
    recipientEmail: job.publishedEmail,
    recipientName:
      job.recruiterName && job.recruiterName !== 'unknown'
        ? job.recruiterName
        : 'Hiring Team',
    companyName: job.companyName,
    roleTitle: job.title,
    applyUrl: job.applyUrl,
    subject: generated.subject,
    body: generated.body,
    recommendedProjects: generated.recommendedProjects,
    matchScore: job.matchScore ?? generated.matchScore,
    resumeId: resume?._id || null,
    resumeName: resume?.name || '',
    status: 'PENDING_APPROVAL',
    contentHash,
    sourceVerification: {
      sourceProvider: job.sourceProvider,
      sourceUrl: job.sourceUrl,
      emailVerifiedFromPosting: true
    }
  });

  job.status = 'DRAFT_CREATED';
  await job.save();

  return { draft, manualRequired: false };
}

export function isAutoSendEnabled(settings) {
  if (typeof settings?.autoSendEnabled === 'boolean') {
    return settings.autoSendEnabled;
  }
  return env.autoSend === true && env.requireApproval === false;
}

export function shouldAutoUseSmtp(user) {
  const smtpReady = Boolean(env.smtpHost && env.smtpUser && env.smtpPass);
  return !user?.gmailConnected && smtpReady;
}

/**
 * Approves and sends a single email draft after strict validation, duplicate check,
 * attachment check, and atomic claim.
 */
export async function approveAndSendDraft({
  draftId,
  userId,
  settings,
  useSmtp = false,
  mailSenderOverride = null
}) {
  const preCheck = await EmailDraft.findById(draftId);
  if (!preCheck) {
    throw Object.assign(new Error('Email draft not found'), { statusCode: 404 });
  }
  if (preCheck.status === 'REJECTED') {
    throw Object.assign(new Error('Rejected emails cannot be sent'), { statusCode: 400 });
  }
  if (preCheck.status === 'SENT' || preCheck.status === 'REPLIED' || preCheck.status === 'INTERVIEW_SCHEDULED') {
    throw Object.assign(new Error('This email has already been sent'), { statusCode: 409 });
  }
  if (preCheck.status === 'SENDING') {
    throw Object.assign(new Error('This email is currently being sent'), { statusCode: 409 });
  }
  if (preCheck.status === 'DELIVERY_UNKNOWN') {
    throw Object.assign(
      new Error('Previous delivery status is uncertain. Reconcile with Gmail Sent folder before retrying.'),
      { statusCode: 409 }
    );
  }
  if (preCheck.status === 'MANUAL_APPLICATION_REQUIRED') {
    throw Object.assign(
      new Error('No verified recipient email. Add a verified recipient email before approving.'),
      { statusCode: 400 }
    );
  }

  // 2. Validate email content & recipient
  const validated = SendValidationSchema.parse({
    recipientEmail: preCheck.recipientEmail,
    subject: preCheck.subject,
    body: preCheck.body
  });
  if (!isValidEmail(validated.recipientEmail)) {
    throw Object.assign(new Error('Invalid or no-reply recipient email address'), { statusCode: 400 });
  }

  // 3. Validate résumé attachment if attached (or require default résumé)
  const targetResumeId = preCheck.resumeId || settings?.defaultResumeId;
  if (!targetResumeId) {
    throw Object.assign(
      new Error('No PDF résumé attached or configured as default. Upload/select a résumé first.'),
      { statusCode: 400 }
    );
  }
  const { resume, buffer } = await getResumeBuffer(targetResumeId);

  // 4. Enforce daily send quota
  const startOfDay = getStartOfDayInTimezone(new Date(), settings?.timezone);
  const sentToday = await EmailDraft.countDocuments({
    status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] },
    sentAt: { $gte: startOfDay }
  });
  const maxDailyEmails = settings?.maxDailyEmails || env.maxDailyEmails;
  if (sentToday >= maxDailyEmails) {
    throw Object.assign(
      new Error(`Daily email sending cap (${maxDailyEmails}) reached`),
      { statusCode: 429 }
    );
  }

  // 5. Duplicate application check (only for primary application emails, not follow-up replies)
  const dedupeKey = buildApplicationDedupeKey({
    recipientEmail: validated.recipientEmail,
    companyName: preCheck.companyName,
    roleTitle: preCheck.roleTitle,
    jobId: preCheck.jobId
  });
  if (!preCheck.isFollowUp) {
    const existingApp = await Application.findOne({
      $or: [{ dedupeKey }, { jobId: preCheck.jobId, applicationType: 'EMAIL' }]
    });
    if (existingApp) {
      throw Object.assign(
        new Error('Duplicate application prevented: you already applied to this role/recipient.'),
        { statusCode: 409 }
      );
    }
  }

  // 6. Atomically claim draft so concurrent or repeated clicks cannot double-send
  const currentHash = computeDraftContentHash({
    recipientEmail: validated.recipientEmail,
    subject: validated.subject,
    body: validated.body,
    resumeId: resume._id
  });

  const claimed = await EmailDraft.findOneAndUpdate(
    {
      _id: draftId,
      status: { $in: ['PENDING_APPROVAL', 'APPROVED', 'FAILED'] }
    },
    {
      $set: {
        status: 'SENDING',
        approvedAt: new Date(),
        approvedContentHash: currentHash,
        sendingClaimedAt: new Date(),
        resumeId: resume._id,
        resumeName: resume.name
      }
    },
    { new: true }
  );

  if (!claimed) {
    throw Object.assign(
      new Error('Email draft could not be claimed (already sending, sent, or rejected).'),
      { statusCode: 409 }
    );
  }

  // 7. Dispatch via Gmail REST API (or SMTP adapter / mocked sender in tests)
  try {
    const sender =
      mailSenderOverride ||
      (useSmtp ? sendEmailViaSmtp : sendEmailViaGmail);

    const sendResult = await sender({
      userId,
      to: validated.recipientEmail,
      subject: validated.subject,
      body: validated.body,
      attachment: {
        fileName: resume.fileName,
        buffer
      }
    });

    // 8. Update draft to SENT
    claimed.status = 'SENT';
    claimed.sentAt = new Date();
    claimed.providerType = sendResult.providerType || (useSmtp ? 'smtp' : 'gmail');
    claimed.providerMessageId = sendResult.providerMessageId || '';
    claimed.threadId = sendResult.threadId || '';
    claimed.failureReason = '';
    claimed.deliveryUncertaintyReason = '';
    await claimed.save();

    // 9. Record Application & update Job
    if (!claimed.isFollowUp) {
      await Application.create({
        jobId: claimed.jobId,
        emailDraftId: claimed._id,
        companyName: claimed.companyName,
        roleTitle: claimed.roleTitle,
        recipientEmail: validated.recipientEmail,
        applyUrl: claimed.applyUrl,
        applicationType: 'EMAIL',
        dedupeKey,
        status: 'APPLIED',
        appliedAt: claimed.sentAt,
        providerMessageId: claimed.providerMessageId,
        threadId: claimed.threadId
      });

      await Job.updateOne({ _id: claimed.jobId }, { $set: { status: 'APPLIED' } });
    }

    await logActivity({
      level: 'info',
      category: 'email',
      action: 'email_sent',
      message: `Sent email to ${validated.recipientEmail} for ${claimed.roleTitle} at ${claimed.companyName}`,
      metadata: { draftId: claimed._id, providerMessageId: claimed.providerMessageId }
    });

    return claimed;
  } catch (err) {
    if (err?.isUncertain) {
      claimed.status = 'DELIVERY_UNKNOWN';
      claimed.deliveryUncertaintyReason = err.message;
      await claimed.save();
      await logActivity({
        level: 'warn',
        category: 'email',
        action: 'email_delivery_unknown',
        message: `Delivery uncertain for ${validated.recipientEmail}: ${err.message}`,
        metadata: { draftId: claimed._id }
      });
      throw Object.assign(err, { statusCode: 502 });
    }

    claimed.status = 'FAILED';
    claimed.failureReason = err.message || 'Email dispatch failed';
    await claimed.save();
    await logActivity({
      level: 'error',
      category: 'email',
      action: 'email_failed',
      message: `Failed sending email to ${validated.recipientEmail}: ${err.message}`,
      metadata: { draftId: claimed._id }
    });
    throw Object.assign(err, { statusCode: 502 });
  }
}

export async function reconcileDraftDelivery({ draftId, userId, reconcilerOverride = null }) {
  const draft = await EmailDraft.findById(draftId);
  if (!draft) {
    throw Object.assign(new Error('Email draft not found'), { statusCode: 404 });
  }
  if (draft.status !== 'DELIVERY_UNKNOWN') {
    return { draft, message: 'Draft does not require reconciliation' };
  }

  const reconciler = reconcilerOverride || reconcileGmailDelivery;
  const result = await reconciler({
    userId,
    recipientEmail: draft.recipientEmail,
    subject: draft.subject
  });

  draft.reconciledAt = new Date();
  if (result.foundInSent) {
    draft.status = 'SENT';
    draft.sentAt = draft.sentAt || new Date();
    draft.providerType = 'gmail';
    draft.providerMessageId = result.providerMessageId || '';
    draft.threadId = result.threadId || '';
    draft.deliveryUncertaintyReason = '';
    await draft.save();

    const dedupeKey = buildApplicationDedupeKey({
      recipientEmail: draft.recipientEmail,
      companyName: draft.companyName,
      roleTitle: draft.roleTitle,
      jobId: draft.jobId
    });
    await Application.findOneAndUpdate(
      { dedupeKey },
      {
        $setOnInsert: {
          jobId: draft.jobId,
          emailDraftId: draft._id,
          companyName: draft.companyName,
          roleTitle: draft.roleTitle,
          recipientEmail: draft.recipientEmail,
          applyUrl: draft.applyUrl,
          applicationType: 'EMAIL',
          dedupeKey,
          status: 'APPLIED',
          appliedAt: draft.sentAt,
          providerMessageId: draft.providerMessageId,
          threadId: draft.threadId
        }
      },
      { upsert: true }
    );
    await Job.updateOne({ _id: draft.jobId }, { $set: { status: 'APPLIED' } });
    return { draft, reconciledAs: 'SENT' };
  }

  draft.status = 'FAILED';
  draft.failureReason = 'Reconciled: message not found in Gmail Sent folder; safe to retry.';
  draft.deliveryUncertaintyReason = '';
  await draft.save();
  return { draft, reconciledAs: 'FAILED' };
}

/**
 * Syncs Gmail replies, classifies them with Gemini, detects bounces/interviews/assignments,
 * and saves suggested response drafts in PENDING_APPROVAL (never auto-sends).
 */
export async function syncAndClassifyReplies({
  userId,
  profile,
  settings,
  gemini = geminiService,
  fetcherOverride = null
}) {
  const fetcher = fetcherOverride || fetchRecentGmailReplies;
  const inboundMessages = await fetcher({ userId, maxResults: 25 });

  let syncedCount = 0;
  let draftsCreated = 0;

  for (const msg of inboundMessages) {
    const exists = await EmailReply.findOne({ gmailMessageId: msg.gmailMessageId });
    if (exists) continue;

    // Match back to original sent draft via threadId or sender domain/email
    let matchedDraft = null;
    if (msg.threadId) {
      matchedDraft = await EmailDraft.findOne({ threadId: msg.threadId });
    }
    if (!matchedDraft && msg.fromEmail) {
      matchedDraft = await EmailDraft.findOne({
        recipientEmail: msg.fromEmail,
        status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] }
      }).sort({ sentAt: -1 });
    }

    const classification = msg.isBounced
      ? {
          category: 'Bounced',
          aiSummary: 'Email delivery bounced or recipient address could not be reached.',
          extractedDetails: {},
          suggestedReplySubject: '',
          suggestedReplyBody: ''
        }
      : await gemini.classifyEmailReply({
          reply: msg,
          originalDraft: matchedDraft,
          profile,
          modelName: settings?.geminiModel
        });

    const application = matchedDraft
      ? await Application.findOne({ emailDraftId: matchedDraft._id })
      : null;

    const replyDoc = await EmailReply.create({
      gmailMessageId: msg.gmailMessageId,
      threadId: msg.threadId,
      emailDraftId: matchedDraft?._id || null,
      applicationId: application?._id || null,
      jobId: matchedDraft?.jobId || null,
      companyName: matchedDraft?.companyName || 'unknown',
      roleTitle: matchedDraft?.roleTitle || 'unknown',
      fromEmail: msg.fromEmail,
      fromName: msg.fromName,
      subject: msg.subject,
      snippet: msg.snippet,
      bodyText: msg.bodyText,
      receivedAt: msg.receivedAt,
      category: classification.category,
      isBounced: msg.isBounced || classification.category === 'Bounced',
      aiSummary: classification.aiSummary,
      extractedDetails: classification.extractedDetails || {},
      suggestedReplySubject: classification.suggestedReplySubject || '',
      suggestedReplyBody: classification.suggestedReplyBody || ''
    });

    syncedCount++;

    if (matchedDraft) {
      if (classification.category === 'Interview Invitation') {
        matchedDraft.status = 'INTERVIEW_SCHEDULED';
      } else if (matchedDraft.status === 'SENT') {
        matchedDraft.status = 'REPLIED';
      }
      await matchedDraft.save();
    }

    if (application) {
      if (classification.category === 'Interview Invitation') {
        application.status = 'INTERVIEW_SCHEDULED';
      } else if (classification.category === 'Assignment Received') {
        application.status = 'ASSIGNMENT_RECEIVED';
      } else if (classification.category === 'Application Accepted') {
        application.status = 'ACCEPTED';
      } else if (classification.category === 'Application Rejected') {
        application.status = 'REJECTED';
      } else {
        application.status = 'REPLIED';
      }
      await application.save();
    }

    // Create Interview or Assignment tracker entry automatically when detected
    if (classification.category === 'Interview Invitation') {
      const parsedDate = classification.extractedDetails?.interviewDate
        ? new Date(classification.extractedDetails.interviewDate)
        : null;
      await Interview.create({
        jobId: matchedDraft?.jobId || null,
        applicationId: application?._id || null,
        emailReplyId: replyDoc._id,
        companyName: matchedDraft?.companyName || msg.fromName || msg.fromEmail,
        roleTitle: matchedDraft?.roleTitle || msg.subject || 'Software Role',
        scheduledAt: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null,
        meetingLink: classification.extractedDetails?.meetingLink || '',
        status: 'SCHEDULED',
        notes: classification.aiSummary
      });
    } else if (classification.category === 'Assignment Received') {
      const parsedDeadline = classification.extractedDetails?.assignmentDeadline
        ? new Date(classification.extractedDetails.assignmentDeadline)
        : null;
      await Assignment.create({
        jobId: matchedDraft?.jobId || null,
        applicationId: application?._id || null,
        emailReplyId: replyDoc._id,
        companyName: matchedDraft?.companyName || msg.fromName || msg.fromEmail,
        roleTitle: matchedDraft?.roleTitle || msg.subject || 'Software Role',
        title: msg.subject || 'Technical Assignment',
        description: classification.aiSummary,
        submissionLink: classification.extractedDetails?.submissionLink || '',
        deadlineAt: parsedDeadline && !Number.isNaN(parsedDeadline.getTime()) ? parsedDeadline : null,
        status: 'PENDING'
      });
    }

    // Save suggested reply draft for manual approval if relevant
    if (
      classification.suggestedReplyBody &&
      !['Bounced', 'Application Rejected'].includes(classification.category) &&
      matchedDraft
    ) {
      const suggestedDraft = await EmailDraft.create({
        jobId: matchedDraft.jobId,
        userId,
        recipientEmail: msg.fromEmail,
        recipientName: msg.fromName || matchedDraft.recipientName || 'Hiring Team',
        companyName: matchedDraft.companyName,
        roleTitle: matchedDraft.roleTitle,
        applyUrl: matchedDraft.applyUrl,
        subject: classification.suggestedReplySubject || `Re: ${msg.subject}`,
        body: classification.suggestedReplyBody,
        matchScore: matchedDraft.matchScore,
        resumeId: matchedDraft.resumeId || settings?.defaultResumeId || null,
        resumeName: matchedDraft.resumeName || '',
        status: 'PENDING_APPROVAL',
        isFollowUp: true,
        parentDraftId: matchedDraft._id,
        replyId: replyDoc._id,
        threadId: msg.threadId
      });
      replyDoc.suggestedDraftId = suggestedDraft._id;
      await replyDoc.save();
      draftsCreated++;
    }
  }

  return { syncedCount, draftsCreated };
}
