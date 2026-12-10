import express from 'express';
import { z } from 'zod';
import { AgentSettings, Profile } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { isAutoSendEnabled } from '../services/emailWorkflowService.js';
import { logActivity } from '../utils/logger.js';

const router = express.Router();

const SettingsUpdateSchema = z.object({
  agentEnabled: z.boolean().optional(),
  searchIntervalMinutes: z.number().int().min(15).max(1440).optional(),
  preferredRoles: z.array(z.string().min(1)).max(30).optional(),
  preferredLocations: z.array(z.string().min(1)).max(30).optional(),
  maxDailyDrafts: z.number().int().min(1).max(200).optional(),
  maxDailyEmails: z.number().int().min(1).max(100).optional(),
  minMatchScore: z.number().min(0).max(100).optional(),
  jobMaxAgeDays: z.number().int().min(1).max(30).optional(),
  geminiModel: z.string().min(3).max(80).optional(),
  defaultResumeId: z.string().nullable().optional(),
  emailSignature: z.string().max(1000).optional(),
  followUpIntervalDays: z.number().int().min(1).max(30).optional(),
  enabledProviders: z
    .object({
      jooble: z.boolean().optional(),
      adzuna: z.boolean().optional(),
      himalayas: z.boolean().optional(),
      remotive: z.boolean().optional(),
      arbeitnow: z.boolean().optional(),
      jobicy: z.boolean().optional(),
      remoteok: z.boolean().optional(),
      indiaBoards: z.boolean().optional(),
      hnHiring: z.boolean().optional(),
      serperSearch: z.boolean().optional(),
      careerPages: z.boolean().optional(),
      geminiGrounding: z.boolean().optional()
    })
    .optional(),
  indiaOnly: z.boolean().optional(),
  autoSendEnabled: z.boolean().nullable().optional(),
  careerPageUrls: z.array(z.string().url()).max(10).optional()
});

const ProfileUpdateSchema = z.object({
  availability: z.string().max(200).optional(),
  skills: z.array(z.string().min(1)).max(50).optional(),
  portfolioUrl: z.string().url().optional(),
  githubUrl: z.string().url().optional(),
  resumeHighlights: z.string().max(4000).optional()
});

router.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    let settings = await AgentSettings.findOne({ singletonKey: 'default' }).lean();
    if (!settings) {
      settings = (await AgentSettings.create({ singletonKey: 'default' })).toObject();
    }
    const profile = await Profile.findOne({}).lean();
    const autoSend = isAutoSendEnabled(settings);
    return res.json({
      settings: {
        ...settings,
        autoSendEnabled: autoSend,
        requireApproval: !autoSend,
        autoSend
      },
      profile
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', requireAuth, async (req, res, next) => {
  try {
    const parsed = SettingsUpdateSchema.parse(req.body);
    let settings = await AgentSettings.findOne({ singletonKey: 'default' });
    if (!settings) {
      settings = await AgentSettings.create({ singletonKey: 'default' });
    }

    if (parsed.enabledProviders) {
      settings.enabledProviders = {
        ...settings.enabledProviders?.toObject?.() || settings.enabledProviders,
        ...parsed.enabledProviders
      };
      delete parsed.enabledProviders;
    }

    Object.assign(settings, parsed);
    await settings.save();

    await logActivity({
      level: 'info',
      category: 'settings',
      action: 'settings_updated',
      message: 'Updated agent settings'
    });

    const autoSend = isAutoSendEnabled(settings);
    return res.json({
      settings: {
        ...settings.toObject(),
        autoSendEnabled: autoSend,
        requireApproval: !autoSend,
        autoSend
      }
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = ProfileUpdateSchema.parse(req.body);
    const profile = await Profile.findOneAndUpdate({}, { $set: parsed }, { new: true });
    return res.json({ profile });
  } catch (err) {
    next(err);
  }
});

router.post('/agent/start', requireAuth, async (_req, res, next) => {
  try {
    const settings = await AgentSettings.findOneAndUpdate(
      { singletonKey: 'default' },
      { $set: { agentEnabled: true } },
      { new: true, upsert: true }
    );
    await logActivity({
      level: 'info',
      category: 'settings',
      action: 'agent_started',
      message: 'Job search agent enabled'
    });
    return res.json({ agentEnabled: settings.agentEnabled });
  } catch (err) {
    next(err);
  }
});

router.post('/agent/pause', requireAuth, async (_req, res, next) => {
  try {
    const settings = await AgentSettings.findOneAndUpdate(
      { singletonKey: 'default' },
      { $set: { agentEnabled: false } },
      { new: true, upsert: true }
    );
    await logActivity({
      level: 'warn',
      category: 'settings',
      action: 'agent_paused',
      message: 'Job search agent paused'
    });
    return res.json({ agentEnabled: settings.agentEnabled });
  } catch (err) {
    next(err);
  }
});

export default router;
