import express from 'express';
import { getDBStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { AgentSettings, CronExecution } from '../models/index.js';
import { requireAuth, requireCronSecret } from '../middleware/auth.js';
import { cronRateLimiter } from '../middleware/rateLimit.js';
import { runScheduledSearchCycle } from '../services/cronSearchService.js';
import { isAutoSendEnabled } from '../services/emailWorkflowService.js';

const router = express.Router();

// Vercel sends GET with a bearer secret. External schedulers can still POST.
async function search(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  try {
    const services = req.app.locals.services || {};
    const result = await runScheduledSearchCycle({
      triggerSource: req.method === 'GET' ? 'vercel' : 'cron-job.org',
      providerOverrides: services.providerOverrides || null,
      gemini: services.gemini,
      mailSenderOverride: services.mailSenderOverride || null,
      maxJobsToAnalyze: 10
    });
    const emailsSent = result.execution?.emailsAutoSent || 0;
    return res.json({
      ok: true,
      status: result.status,
      execution: result.execution,
      emailsSent,
      note: emailsSent
        ? `Auto-sent ${emailsSent} eligible email(s).`
        : 'No applications sent. Check execution status, logs and errors.'
    });
  } catch (err) {
    next(err);
  }
}

router.head('/cron/search', (_req, res) => res.sendStatus(405));
router.get('/cron/search', cronRateLimiter, requireCronSecret, search);
router.post('/cron/search', cronRateLimiter, requireCronSecret, search);

router.get('/cron/logs', requireAuth, async (_req, res, next) => {
  try {
    const items = await CronExecution.find({}).sort({ startedAt: -1 }).limit(30).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/health', async (_req, res) => {
  const settings = await AgentSettings.findOne({ singletonKey: 'default' }).lean().catch(() => null);
  const autoSend = isAutoSendEnabled(settings);
  return res.json({
    ok: true,
    service: 'careerpilot-ai-job-agent',
    dbStatus: getDBStatus(),
    timezone: env.timezone,
    requireApproval: !autoSend,
    autoSend,
    timestamp: new Date().toISOString()
  });
});

export default router;
