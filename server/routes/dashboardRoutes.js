import express from 'express';
import {
  ActivityLog,
  AgentSettings,
  APIUsage,
  EmailDraft,
  EmailReply,
  Interview,
  Job
} from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { formatInTimezone, getDateKey, getStartOfDayInTimezone } from '../utils/timezone.js';

const router = express.Router();

router.get('/stats', requireAuth, async (req, res, next) => {
  try {
    const settings = await AgentSettings.findOne({ singletonKey: 'default' }).lean();
    const tz = settings?.timezone || 'Asia/Kolkata';
    const startOfDay = getStartOfDayInTimezone(new Date(), tz);
    const todayKey = getDateKey(new Date(), tz);
    const minMatchScore = settings?.minMatchScore ?? 75;

    const [
      totalJobsFound,
      jobsFoundToday,
      highMatchJobs,
      pendingEmails,
      approvedEmails,
      emailsSentToday,
      totalEmailsSent,
      failedEmails,
      deliveryUnknownEmails,
      manualRequiredCount,
      hrReplies,
      upcomingInterviews,
      geminiUsageToday,
      recentActivities,
      allJobsForChart,
      allSentForChart
    ] = await Promise.all([
      Job.countDocuments({}),
      Job.countDocuments({ discoveredAt: { $gte: startOfDay } }),
      Job.countDocuments({ matchScore: { $gte: minMatchScore } }),
      EmailDraft.countDocuments({ status: 'PENDING_APPROVAL' }),
      EmailDraft.countDocuments({ status: 'APPROVED' }),
      EmailDraft.countDocuments({
        status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] },
        sentAt: { $gte: startOfDay }
      }),
      EmailDraft.countDocuments({
        status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] }
      }),
      EmailDraft.countDocuments({ status: 'FAILED' }),
      EmailDraft.countDocuments({ status: 'DELIVERY_UNKNOWN' }),
      EmailDraft.countDocuments({ status: 'MANUAL_APPLICATION_REQUIRED' }),
      EmailReply.countDocuments({}),
      Interview.countDocuments({ status: { $in: ['SCHEDULED', 'RESCHEDULED'] } }),
      APIUsage.findOne({ provider: 'gemini', dateKey: todayKey }).lean(),
      ActivityLog.find({}).sort({ createdAt: -1 }).limit(12).lean(),
      Job.find({ discoveredAt: { $gte: new Date(Date.now() - 7 * 86400000) } })
        .select('discoveredAt sourceProvider matchScore')
        .lean(),
      EmailDraft.find({
        status: { $in: ['SENT', 'REPLIED', 'INTERVIEW_SCHEDULED'] },
        sentAt: { $gte: new Date(Date.now() - 7 * 86400000) }
      })
        .select('sentAt')
        .lean()
    ]);

    // Build 7-day trend chart in Asia/Kolkata
    const daysMap = new Map();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = getDateKey(d, tz);
      daysMap.set(key, { date: key.slice(5), jobs: 0, emailsSent: 0 });
    }
    for (const j of allJobsForChart) {
      const key = getDateKey(new Date(j.discoveredAt), tz);
      if (daysMap.has(key)) daysMap.get(key).jobs += 1;
    }
    for (const e of allSentForChart) {
      if (!e.sentAt) continue;
      const key = getDateKey(new Date(e.sentAt), tz);
      if (daysMap.has(key)) daysMap.get(key).emailsSent += 1;
    }

    // Provider distribution
    const providerCounts = {};
    for (const j of allJobsForChart) {
      providerCounts[j.sourceProvider] = (providerCounts[j.sourceProvider] || 0) + 1;
    }

    return res.json({
      timezone: tz,
      agentEnabled: settings?.agentEnabled ?? true,
      metrics: {
        totalJobsFound,
        jobsFoundToday,
        highMatchJobs,
        pendingEmails,
        approvedEmails,
        emailsSentToday,
        totalEmailsSent,
        failedEmails,
        deliveryUnknownEmails,
        manualRequiredCount,
        hrReplies,
        upcomingInterviews,
        lastSearchTime: settings?.lastSearchAt || null,
        lastSearchTimeFormatted: formatInTimezone(settings?.lastSearchAt, tz),
        nextScheduledSearch: settings?.nextScheduledSearchAt || null,
        nextScheduledSearchFormatted: formatInTimezone(settings?.nextScheduledSearchAt, tz),
        geminiApiUsage: {
          requestsToday: geminiUsageToday?.requestCount || 0,
          successToday: geminiUsageToday?.successCount || 0,
          errorsToday: geminiUsageToday?.errorCount || 0,
          quotaExceededToday: geminiUsageToday?.quotaExceededCount || 0,
          tokensInput: geminiUsageToday?.tokensInput || 0,
          tokensOutput: geminiUsageToday?.tokensOutput || 0
        }
      },
      charts: {
        dailyTrend: Array.from(daysMap.values()),
        providers: Object.entries(providerCounts).map(([name, count]) => ({ name, count }))
      },
      recentActivities
    });
  } catch (err) {
    next(err);
  }
});

export default router;
