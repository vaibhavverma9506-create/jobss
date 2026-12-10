import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AgentSettings, EmailDraft, Job, Profile, Resume } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import {
  generateDraftsFromContacts,
  getContactListSummary
} from '../services/contactListDraftService.js';
import {
  approveAndSendDraft,
  computeDraftContentHash,
  reconcileDraftDelivery
} from '../services/emailWorkflowService.js';
import { geminiService } from '../services/geminiService.js';
import { logActivity } from '../utils/logger.js';
import { isValidEmail } from '../utils/sanitize.js';

const router = express.Router();

function isSmtpConfigured() {
  return Boolean(env.smtpHost && env.smtpUser && env.smtpPass);
}

function shouldUseSmtp(req) {
  if (typeof req.body?.useSmtp === 'boolean') return req.body.useSmtp;
  return !req.user?.gmailConnected && isSmtpConfigured();
}

const GenerateContactsSchema = z.object({
  batchSize: z.number().int().min(1).max(25).optional().default(5),
  roleTitle: z
    .string()
    .min(2)
    .max(120)
    .optional()
    .default('Software Engineer / Full Stack Developer Intern')
});

const EditDraftSchema = z.object({
  recipientEmail: z.string().email().or(z.literal('')).optional(),
  recipientName: z.string().min(1).max(120).optional(),
  subject: z.string().min(3).max(200).optional(),
  body: z.string().min(10).max(5000).optional(),
  resumeId: z.string().nullable().optional()
});

const BulkApproveSchema = z.object({
  draftIds: z.array(z.string().min(1)).min(1).max(25),
  confirmed: z.literal(true)
});

router.get('/pending', requireAuth, async (req, res, next) => {
  try {
    const statusFilter = req.query.status
      ? String(req.query.status)
      : { $in: ['PENDING_APPROVAL', 'APPROVED'] };

    const drafts = await EmailDraft.find({ status: statusFilter })
      .populate('jobId', 'location workMode stipendOrSalary applyUrl sourceProvider sourceUrl postedAt')
      .populate('resumeId', 'name category fileName fileSize')
      .sort({ matchScore: -1, createdAt: -1 })
      .lean();

    return res.json({ items: drafts });
  } catch (err) {
    next(err);
  }
});

router.get('/sent', requireAuth, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const filter = { status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] } };

    const [items, total] = await Promise.all([
      EmailDraft.find(filter)
        .populate('resumeId', 'name category fileName')
        .sort({ sentAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      EmailDraft.countDocuments(filter)
    ]);

    return res.json({
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/failed', requireAuth, async (req, res, next) => {
  try {
    const items = await EmailDraft.find({
      status: { $in: ['FAILED', 'DELIVERY_UNKNOWN', 'REJECTED'] }
    })
      .populate('resumeId', 'name category fileName')
      .sort({ updatedAt: -1 })
      .lean();

    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/contacts-summary', requireAuth, async (req, res, next) => {
  try {
    const services = req.app.locals.services || {};
    const [summary, settings] = await Promise.all([
      getContactListSummary(services.contactsFilePath),
      AgentSettings.findOne({ singletonKey: 'default' }).lean()
    ]);
    const autoSendActive = Boolean(
      typeof settings?.autoSendEnabled === 'boolean'
        ? settings.autoSendEnabled
        : env.autoSend && !env.requireApproval
    );
    return res.json({
      totalInFile: summary.totalInFile,
      validCount: summary.validCount,
      invalidCount: summary.invalidCount,
      alreadyDraftedCount: summary.alreadyDraftedCount,
      remainingCount: summary.remainingCount,
      smtpConfigured: isSmtpConfigured(),
      gmailConnected: Boolean(req.user?.gmailConnected),
      autoSendEnabled: autoSendActive
    });
  } catch (err) {
    next(err);
  }
});

router.post('/generate-from-contacts', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const { batchSize, roleTitle } = GenerateContactsSchema.parse(req.body || {});
    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};

    const result = await generateDraftsFromContacts({
      userId: req.user._id,
      user: req.user,
      profile,
      settings,
      batchSize,
      roleTitle,
      gemini: services.gemini || geminiService,
      mailSenderOverride: services.mailSenderOverride || null,
      filePath: services.contactsFilePath,
      delayMs: services.contactDelayMs ?? 350
    });

    return res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const payload = EditDraftSchema.parse(req.body);
    const draft = await EmailDraft.findById(req.params.id);
    if (!draft) return res.status(404).json({ error: 'Email draft not found' });

    if (['SENT', 'SENDING', 'REPLIED', 'INTERVIEW_SCHEDULED'].includes(draft.status)) {
      return res.status(409).json({ error: 'Cannot edit an email that has already been sent' });
    }

    if (payload.recipientEmail !== undefined) {
      if (payload.recipientEmail && !isValidEmail(payload.recipientEmail)) {
        return res.status(400).json({ error: 'Invalid or noreply recipient email address' });
      }
      draft.recipientEmail = payload.recipientEmail.trim().toLowerCase();
      if (draft.status === 'MANUAL_APPLICATION_REQUIRED' && draft.recipientEmail) {
        draft.status = 'PENDING_APPROVAL';
      }
    }
    if (payload.recipientName !== undefined) draft.recipientName = payload.recipientName;
    if (payload.subject !== undefined) draft.subject = payload.subject;
    if (payload.body !== undefined) draft.body = payload.body;

    if (payload.resumeId !== undefined) {
      if (payload.resumeId === null) {
        draft.resumeId = null;
        draft.resumeName = '';
      } else {
        const resume = await Resume.findById(payload.resumeId);
        if (!resume) return res.status(404).json({ error: 'Selected résumé not found' });
        draft.resumeId = resume._id;
        draft.resumeName = resume.name;
      }
    }

    // Security invariant: Editing content resets approval status to PENDING_APPROVAL
    // so the final edited content must be explicitly approved before sending.
    if (draft.status === 'APPROVED') {
      draft.status = 'PENDING_APPROVAL';
    }
    draft.approvedAt = null;
    draft.approvedContentHash = '';
    draft.editedAfterGeneration = true;
    draft.lastEditedAt = new Date();
    draft.contentHash = computeDraftContentHash({
      recipientEmail: draft.recipientEmail,
      subject: draft.subject,
      body: draft.body,
      resumeId: draft.resumeId
    });

    await draft.save();
    return res.json({ draft });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', requireAuth, async (req, res, next) => {
  try {
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};
    const useSmtp = shouldUseSmtp(req);

    const sent = await approveAndSendDraft({
      draftId: req.params.id,
      userId: req.user._id,
      settings,
      useSmtp,
      mailSenderOverride: services.mailSenderOverride || null
    });

    return res.json({
      message: `Email approved and sent via ${useSmtp ? 'Nodemailer SMTP' : 'Gmail'}!`,
      draft: sent
    });
  } catch (err) {
    next(err);
  }
});

router.post('/bulk-approve', requireAuth, async (req, res, next) => {
  try {
    const { draftIds } = BulkApproveSchema.parse(req.body);
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};
    const useSmtp = shouldUseSmtp(req);

    const results = [];
    for (const draftId of draftIds) {
      try {
        const sent = await approveAndSendDraft({
          draftId,
          userId: req.user._id,
          settings,
          useSmtp,
          mailSenderOverride: services.mailSenderOverride || null
        });
        results.push({ draftId, ok: true, status: sent.status, providerMessageId: sent.providerMessageId });
      } catch (err) {
        results.push({ draftId, ok: false, error: err.message });
      }
    }

    return res.json({ results });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reject', requireAuth, async (req, res, next) => {
  try {
    const draft = await EmailDraft.findById(req.params.id);
    if (!draft) return res.status(404).json({ error: 'Email draft not found' });
    if (['SENT', 'SENDING', 'REPLIED', 'INTERVIEW_SCHEDULED'].includes(draft.status)) {
      return res.status(409).json({ error: 'Cannot reject an already sent email' });
    }

    draft.status = 'REJECTED';
    draft.rejectedAt = new Date();
    draft.rejectionReason = String(req.body?.reason || '').slice(0, 300);
    await draft.save();

    await logActivity({
      level: 'info',
      category: 'email',
      action: 'email_rejected',
      message: `Rejected email draft for ${draft.roleTitle} at ${draft.companyName}`
    });

    return res.json({ draft });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/regenerate', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const draft = await EmailDraft.findById(req.params.id);
    if (!draft) return res.status(404).json({ error: 'Email draft not found' });
    if (['SENT', 'SENDING', 'REPLIED', 'INTERVIEW_SCHEDULED'].includes(draft.status)) {
      return res.status(409).json({ error: 'Cannot regenerate an already sent email' });
    }

    const job = await Job.findById(draft.jobId);
    if (!job) return res.status(404).json({ error: 'Linked job not found' });

    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const resume = draft.resumeId ? await Resume.findById(draft.resumeId) : null;
    const services = req.app.locals.services || {};
    const gemini = services.gemini || geminiService;

    const generated = await gemini.generateApplicationEmail({
      job,
      profile,
      resumeSummary: resume?.extractedSummary || '',
      signature: settings?.emailSignature || '',
      modelName: settings?.geminiModel
    });

    draft.subject = generated.subject;
    draft.body = generated.body;
    draft.recommendedProjects = generated.recommendedProjects;
    draft.approvedAt = null;
    draft.approvedContentHash = '';
    if (draft.status === 'APPROVED' || draft.status === 'FAILED') {
      draft.status = 'PENDING_APPROVAL';
    }
    draft.contentHash = computeDraftContentHash({
      recipientEmail: draft.recipientEmail,
      subject: draft.subject,
      body: draft.body,
      resumeId: draft.resumeId
    });
    await draft.save();

    return res.json({ draft });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reconcile', requireAuth, async (req, res, next) => {
  try {
    const services = req.app.locals.services || {};
    const result = await reconcileDraftDelivery({
      draftId: req.params.id,
      userId: req.user._id,
      reconcilerOverride: services.reconcilerOverride || null
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const draft = await EmailDraft.findById(req.params.id);
    if (!draft) return res.status(404).json({ error: 'Email draft not found' });
    if (['SENT', 'SENDING', 'REPLIED', 'INTERVIEW_SCHEDULED'].includes(draft.status)) {
      return res.status(409).json({ error: 'Cannot delete a sent application record' });
    }
    await EmailDraft.deleteOne({ _id: draft._id });
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
