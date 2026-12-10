import express from 'express';
import { getDBStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { CronExecution } from '../models/index.js';
import { requireAuth, requireCronSecret } from '../middleware/auth.js';
import { cronRateLimiter } from '../middleware/rateLimit.js';
import { runScheduledSearchCycle } from '../services/cronSearchService.js';

const router = express.Router();

/**
 * External scheduler endpoint (Cron-job.org every 30 minutes).
 * Protected by CRON_SECRET. NEVER sends emails.
 */
router.post('/cron/search', cronRateLimiter, requireCronSecret, async (req, res, next) => {
  try {
    const services = req.app.locals.services || {};
    const result = await runScheduledSearchCycle({
      triggerSource: 'cron-job.org',
      providerOverrides: services.providerOverrides || null,
      gemini: services.gemini,
      maxJobsToAnalyze: 10
    });
    return res.json({
      ok: true,
      status: result.status,
      execution: result.execution,
      emailsSent: 0,
      note: 'Scheduled execution only creates PENDING_APPROVAL drafts and never sends emails.'
    });
  } catch (err) {
    next(err);
  }
});

router.get('/cron/logs', requireAuth, async (_req, res, next) => {
  try {
    const items = await CronExecution.find({}).sort({ startedAt: -1 }).limit(30).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/health', (_req, res) => {
  return res.json({
    ok: true,
    service: 'careerpilot-ai-job-agent',
    dbStatus: getDBStatus(),
    timezone: env.timezone,
    requireApproval: true,
    autoSend: false,
    timestamp: new Date().toISOString()
  });
});

export default router;
