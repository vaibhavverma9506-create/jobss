import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { Application, EmailDraft, Job } from '../models/index.js';
import { sha256 } from '../utils/crypto.js';
import { logActivity } from '../utils/logger.js';
import { isValidEmail } from '../utils/sanitize.js';
import { getStartOfDayInTimezone } from '../utils/timezone.js';
import {
  approveAndSendDraft,
  computeDraftContentHash,
  isAutoSendEnabled,
  resolveResumeForJob,
  shouldAutoUseSmtp
} from './emailWorkflowService.js';
import { geminiService } from './geminiService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_EMAILS_PATH = path.resolve(__dirname, '../config/emails.json');

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com',
  'zoho.com',
  'proton.me',
  'protonmail.com',
  'rediffmail.com'
]);

const GENERIC_PREFIXES = new Set([
  'info',
  'admin',
  'contact',
  'contactus',
  'support',
  'help',
  'sales',
  'mktg',
  'marketing',
  'hr',
  'careers',
  'career',
  'jobs',
  'job',
  'recruiting',
  'recruitment',
  'talent',
  'team',
  'hello',
  'hi',
  'press',
  'media',
  'enquiry',
  'enquiries',
  'inquire',
  'ir',
  'irteam',
  'invrel',
  'investor',
  'investorrelations',
  'investor.relations',
  'investorservices',
  'ceo',
  'founder',
  'cmo',
  'vc',
  'office',
  'welcome',
  'mail',
  'allcommunity',
  'social',
  'corporate',
  'service',
  'invest'
]);

const VALID_TLDS = new Set([
  'com', 'in', 'io', 'org', 'co', 'net', 'edu', 'ai', 'app', 'tech', 'space',
  'fun', 'vc', 'de', 'uk', 'ru', 'se', 'fr', 'jp', 'cn', 'ca', 'il', 'my'
]);

export function isCleanContactEmail(rawEmail) {
  if (!isValidEmail(rawEmail)) return false;
  const email = rawEmail.trim().toLowerCase();
  const domain = email.split('@')[1] || '';
  const tld = domain.split('.').pop() || '';
  if (!VALID_TLDS.has(tld)) return false;
  return true;
}

export function inferCompanyFromEmail(email) {
  const clean = email.trim().toLowerCase();
  const [localPart, domain] = clean.split('@');
  const parts = domain.split('.');
  const isFree = FREE_EMAIL_DOMAINS.has(domain);

  let companyName = 'Hiring Company';
  let companyWebsite = 'unknown';

  if (!isFree && parts.length >= 2) {
    // Handle ccTLDs like company.co.in, company.co.uk, company.org.in
    const secondLast = parts[parts.length - 2];
    const baseLabel =
      ['co', 'org', 'ac', 'edu', 'com'].includes(secondLast) && parts.length >= 3
        ? parts[parts.length - 3]
        : parts[parts.length - 2];
    companyName = baseLabel
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    companyWebsite = `https://${domain}`;
  } else {
    // Free email provider: derive a clean label from local part without inventing fake domain
    const cleanLocal = localPart.replace(/[0-9._-]+/g, ' ').trim();
    if (cleanLocal.length >= 3) {
      companyName = cleanLocal.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  let recruiterName = 'Hiring Team';
  const firstSegment = localPart.split('.')[0].replace(/[^a-z]/g, '');
  if (
    firstSegment.length >= 3 &&
    firstSegment.length <= 16 &&
    !GENERIC_PREFIXES.has(localPart) &&
    !GENERIC_PREFIXES.has(firstSegment) &&
    !isFree
  ) {
    recruiterName = firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1);
  }

  return {
    email: clean,
    domain,
    isFreeEmail: isFree,
    companyName,
    companyWebsite,
    recruiterName
  };
}

export async function loadContactsFile(filePath = DEFAULT_EMAILS_PATH) {
  const raw = await fs.readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('emails.json must contain a JSON array of email strings');
  }

  const uniqueValid = [];
  const seen = new Set();
  let invalidCount = 0;

  for (const item of parsed) {
    const email = String(item || '').trim().toLowerCase();
    if (!email || !isCleanContactEmail(email)) {
      invalidCount++;
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    uniqueValid.push(email);
  }

  return {
    totalInFile: parsed.length,
    uniqueValid,
    invalidCount
  };
}

export async function getContactListSummary(filePath = DEFAULT_EMAILS_PATH) {
  const { totalInFile, uniqueValid, invalidCount } = await loadContactsFile(filePath);
  const [existingDrafts, existingApps] = await Promise.all([
    EmailDraft.find({ recipientEmail: { $in: uniqueValid } }).select('recipientEmail').lean(),
    Application.find({ recipientEmail: { $in: uniqueValid } }).select('recipientEmail').lean()
  ]);

  const handledSet = new Set([
    ...existingDrafts.map((d) => d.recipientEmail),
    ...existingApps.map((a) => a.recipientEmail)
  ]);

  const remainingEmails = uniqueValid.filter((e) => !handledSet.has(e));

  return {
    totalInFile,
    validCount: uniqueValid.length,
    invalidCount,
    alreadyDraftedCount: handledSet.size,
    remainingCount: remainingEmails.length,
    remainingEmails
  };
}

/**
 * Generates personalized email drafts one by one using Gemini for companies in
 * server/config/emails.json, and auto-sends them when auto-send is enabled.
 */
export async function generateDraftsFromContacts({
  userId,
  user = null,
  profile,
  settings,
  batchSize = 5,
  roleTitle = 'Software Engineer / Full Stack Developer Intern',
  gemini = geminiService,
  mailSenderOverride = null,
  filePath = DEFAULT_EMAILS_PATH,
  delayMs = 350
}) {
  const summary = await getContactListSummary(filePath);
  const startOfDay = getStartOfDayInTimezone(new Date(), settings?.timezone);
  const todayDraftCount = await EmailDraft.countDocuments({ createdAt: { $gte: startOfDay } });
  const maxDailyDrafts = settings?.maxDailyDrafts || env.maxDailyDrafts;
  const remainingDailyAllowance = Math.max(0, maxDailyDrafts - todayDraftCount);

  if (remainingDailyAllowance === 0) {
    throw Object.assign(
      new Error(`Daily draft limit (${maxDailyDrafts}) reached. Increase Max Daily Drafts in Settings to generate more.`),
      { statusCode: 429 }
    );
  }

  const effectiveLimit = Math.min(Number(batchSize) || 5, 25, remainingDailyAllowance);
  const targets = summary.remainingEmails.slice(0, effectiveLimit);
  const defaultResume = await resolveResumeForJob(null, settings?.defaultResumeId);

  const createdDrafts = [];
  const errors = [];
  let sentCount = 0;
  const autoSendActive = isAutoSendEnabled(settings);

  for (let i = 0; i < targets.length; i++) {
    const email = targets[i];
    const info = inferCompanyFromEmail(email);

    try {
      const dedupeHash = sha256(`contact:${email}`);
      let job = await Job.findOne({ dedupeHash });
      if (!job) {
        job = await Job.create({
          companyName: info.companyName,
          companyWebsite: info.companyWebsite,
          title: roleTitle,
          description: `Direct outreach application to ${info.companyName} (${info.domain}) for ${roleTitle}. Express interest in contributing with React.js, Next.js, Node.js, Express.js, MongoDB, Java, and REST APIs.`,
          requiredSkills: ['JavaScript', 'React.js', 'Node.js', 'Express.js', 'MongoDB', 'Java'],
          location: 'India / Remote',
          workMode: 'unknown',
          stipendOrSalary: 'unknown',
          experienceRequirement: 'Internship / Entry-level',
          graduationEligibility: 'June 2027 B.Tech CSE',
          applyUrl:
            info.companyWebsite !== 'unknown' ? info.companyWebsite : `mailto:${email}`,
          publishedEmail: email,
          recruiterName: info.recruiterName,
          sourceUrl:
            info.companyWebsite !== 'unknown' ? info.companyWebsite : `mailto:${email}`,
          sourceProvider: 'manual',
          providerJobId: `contact-${email}`,
          dedupeHash,
          matchScore: 80,
          status: 'ANALYZED'
        });
      }

      const generated = await gemini.generateApplicationEmail({
        job,
        profile,
        resumeSummary: defaultResume?.extractedSummary || '',
        signature: settings?.emailSignature || '',
        modelName: settings?.geminiModel
      });

      const contentHash = computeDraftContentHash({
        recipientEmail: email,
        subject: generated.subject,
        body: generated.body,
        resumeId: defaultResume?._id
      });

      const draft = await EmailDraft.create({
        jobId: job._id,
        userId,
        recipientEmail: email,
        recipientName: info.recruiterName,
        companyName: info.companyName,
        roleTitle,
        applyUrl: job.applyUrl,
        subject: generated.subject,
        body: generated.body,
        recommendedProjects: generated.recommendedProjects || [],
        matchScore: 80,
        resumeId: defaultResume?._id || null,
        resumeName: defaultResume?.name || '',
        status: 'PENDING_APPROVAL',
        contentHash,
        sourceVerification: {
          sourceProvider: 'manual',
          sourceUrl: 'server/config/emails.json',
          emailVerifiedFromPosting: true
        }
      });

      job.status = 'DRAFT_CREATED';
      await job.save();
      createdDrafts.push(draft);

      if (autoSendActive && userId) {
        try {
          await approveAndSendDraft({
            draftId: draft._id,
            userId,
            settings,
            useSmtp: shouldAutoUseSmtp(user),
            mailSenderOverride
          });
          sentCount++;
        } catch (sendErr) {
          errors.push({ email, error: `Auto-send failed: ${sendErr.message}` });
        }
      }

      if (delayMs > 0 && i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    } catch (err) {
      errors.push({ email, error: err.message });
      const msg = String(err.message || '').toLowerCase();
      if (msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted')) {
        break;
      }
    }
  }

  await logActivity({
    level: errors.length ? 'warn' : 'info',
    category: 'email',
    action: 'contact_drafts_generated',
    message: `Generated ${createdDrafts.length} email drafts one-by-one from emails.json (${sentCount} auto-sent, ${errors.length} errors).`
  });

  return {
    processed: targets.length,
    created: createdDrafts.length,
    sentCount,
    autoSent: autoSendActive,
    remainingCount: Math.max(0, summary.remainingCount - createdDrafts.length),
    drafts: createdDrafts,
    errors
  };
}
