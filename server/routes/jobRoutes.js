import express from 'express';
import { z } from 'zod';
import { AgentSettings, Application, Job, Profile } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { runScheduledSearchCycle } from '../services/cronSearchService.js';
import {
  analyzeJobWithAI,
  buildApplicationDedupeKey,
  createEmailDraftForJob
} from '../services/emailWorkflowService.js';
import { searchJobsWithGeminiAI } from '../services/jobSearchService.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const search = String(req.query.search || '').trim();
    const location = String(req.query.location || '').trim();
    const workMode = String(req.query.workMode || '').trim();
    const sourceProvider = String(req.query.source || '').trim();
    const status = String(req.query.status || '').trim();
    const minScore = req.query.minScore !== undefined && req.query.minScore !== ''
      ? Number(req.query.minScore)
      : null;
    const sortBy = String(req.query.sortBy || 'discoveredAt');
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const filter = {};
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { requiredSkills: { $regex: search, $options: 'i' } }
      ];
    }
    if (location) filter.location = { $regex: location, $options: 'i' };
    if (workMode) filter.workMode = workMode;
    if (sourceProvider) filter.sourceProvider = sourceProvider;
    if (status) filter.status = status;
    if (minScore !== null && !Number.isNaN(minScore)) {
      filter.matchScore = { $gte: minScore };
    }

    const allowedSort = new Set(['discoveredAt', 'postedAt', 'matchScore', 'companyName']);
    const sortField = allowedSort.has(sortBy) ? sortBy : 'discoveredAt';

    const [items, total] = await Promise.all([
      Job.find(filter)
        .sort({ [sortField]: sortOrder, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Job.countDocuments(filter)
    ]);

    return res.json({
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/search', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const services = req.app.locals.services || {};
    const result = await runScheduledSearchCycle({
      triggerSource: 'manual',
      providerOverrides: services.providerOverrides || null,
      gemini: services.gemini,
      mailSenderOverride: services.mailSenderOverride || null,
      maxJobsToAnalyze: 10
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/gemini-search', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const BodySchema = z.object({
      query: z.string().max(120).optional().default(''),
      location: z.string().max(120).optional().default(''),
      maxJobs: z.number().int().min(1).max(20).optional().default(12)
    });
    const { query, location, maxJobs } = BodySchema.parse(req.body || {});
    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};

    const result = await searchJobsWithGeminiAI({
      settings,
      profile,
      query,
      location,
      maxJobs,
      gemini: services.gemini,
      providerOverrides: services.providerOverrides || null
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id).lean();
    if (!job) return res.status(404).json({ error: 'Job not found' });
    return res.json({ job });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/analyze', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};
    const updated = await analyzeJobWithAI({
      job,
      profile,
      settings,
      gemini: services.gemini
    });
    return res.json({ job: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/generate-email', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const BodySchema = z.object({ forceRegenerate: z.boolean().optional() }).optional();
    const parsed = BodySchema.parse(req.body);
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};

    const result = await createEmailDraftForJob({
      job,
      profile,
      settings,
      userId: req.user._id,
      gemini: services.gemini,
      forceRegenerate: parsed?.forceRegenerate || false
    });

    return res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/mark-manual-applied', requireAuth, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const dedupeKey = buildApplicationDedupeKey({
      recipientEmail: '',
      companyName: job.companyName,
      roleTitle: job.title,
      jobId: job._id
    });

    await Application.findOneAndUpdate(
      { dedupeKey },
      {
        $setOnInsert: {
          jobId: job._id,
          companyName: job.companyName,
          roleTitle: job.title,
          applyUrl: job.applyUrl,
          applicationType: 'MANUAL_LINK',
          dedupeKey,
          status: 'APPLIED',
          appliedAt: new Date()
        }
      },
      { upsert: true }
    );

    job.status = 'APPLIED';
    await job.save();

    return res.json({ job });
  } catch (err) {
    next(err);
  }
});

export default router;
