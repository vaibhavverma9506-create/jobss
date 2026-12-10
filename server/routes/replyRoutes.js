import express from 'express';
import { AgentSettings, EmailReply, Profile } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { syncAndClassifyReplies } from '../services/emailWorkflowService.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const category = String(req.query.category || '').trim();
    const filter = category ? { category } : {};
    const items = await EmailReply.find(filter)
      .populate('suggestedDraftId', 'status subject body recipientEmail')
      .sort({ receivedAt: -1 })
      .limit(100)
      .lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/sync', requireAuth, aiRateLimiter, async (req, res, next) => {
  try {
    const profile = await Profile.findOne({});
    const settings = await AgentSettings.findOne({ singletonKey: 'default' });
    const services = req.app.locals.services || {};
    const result = await syncAndClassifyReplies({
      userId: req.user._id,
      profile,
      settings,
      gemini: services.gemini,
      fetcherOverride: services.replyFetcherOverride || null
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
