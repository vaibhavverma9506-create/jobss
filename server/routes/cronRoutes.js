import express from 'express';
import { getDBStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { AgentSettings, CronExecution } from '../models/index.js';
import { requireAuth, requireCronSecret } from '../middleware/auth.js';
import { cronRateLimiter } from '../middleware/rateLimit.js';
import { runScheduledSearchCycle } from '../services/cronSearchService.js';
import { isAutoSendEnabled } from '../services/emailWorkflowService.js';

const router = express.Router();

/**
 * External scheduler endpoint (Cron-job.org every 30 minutes).
 * Protected by CRON_SECRET. Auto-sends only if explicitly enabled in env/settings.
 */
router.post('/cron/search', cronRateLimiter, requireCronSecret, async (req, res, next) => {
  try {
    const services = req.app.locals.services || {};
    const result = await runScheduledSearchCycle({
      triggerSource: 'cron-job.org',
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
        : 'Scheduled execution saved PENDING_APPROVAL drafts without sending.'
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
