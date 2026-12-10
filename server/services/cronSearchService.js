import { findHiringContact } from './hiringContactService.js';
import crypto from 'node:crypto';
import {
  AgentSettings,
  CronExecution,
  ExecutionLock,
  Job,
  Profile,
  User
} from '../models/index.js';
import { logActivity } from '../utils/logger.js';
import {
  analyzeJobWithAI,
  approveAndSendDraft,
  createEmailDraftForJob,
  isAutoSendEnabled,
  shouldAutoUseSmtp
} from './emailWorkflowService.js';
import { geminiService } from './geminiService.js';
import { searchAndStoreJobs } from './jobSearchService.js';
import { ensureBootstrapData } from './seedService.js';

const LOCK_NAME = 'job_search_cycle';
const LOCK_TTL_MS = 5 * 60 * 1000;
const SOFT_DEADLINE_MS = 45 * 1000; // Leave headroom inside Vercel 60s serverless limit

/**
 * Executes one bounded job-discovery, AI-matching, and draft-generation cycle.
 * Sends newly generated drafts automatically ONLY when auto-send is explicitly enabled.
 */
export async function runScheduledSearchCycle({
  triggerSource = 'cron-job.org',
  providerOverrides = null,
  gemini = geminiService,
  mailSenderOverride = null,
  maxJobsToAnalyze = 10
} = {}) {
  const startedAt = new Date();
  const lockOwner = `${triggerSource}:${crypto.randomUUID()}`;

  await ensureBootstrapData();
  const settings = await AgentSettings.findOne({ singletonKey: 'default' });
  const profile = await Profile.findOne({});
  const adminUser = await User.findOne({});

  if (!settings?.agentEnabled) {
    const skipped = await CronExecution.create({
      triggerSource,
      status: 'SKIPPED_PAUSED',
      startedAt,
      finishedAt: new Date(),
      durationMs: Date.now() - startedAt.getTime(),
      logs: ['Agent is paused in settings; search cycle skipped.']
    });
    return { status: 'SKIPPED_PAUSED', execution: skipped };
  }

  // Acquire DB-backed distributed lock
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOCK_TTL_MS);

  // Clean up expired lock first if TTL index hasn't swept yet
  await ExecutionLock.deleteMany({ lockName: LOCK_NAME, expiresAt: { $lte: now } });

  let lockAcquired = false;
  try {
    await ExecutionLock.create({
      lockName: LOCK_NAME,
      lockedBy: lockOwner,
      lockedAt: now,
      expiresAt,
      metadata: { triggerSource }
    });
    lockAcquired = true;
  } catch (err) {
    if (err.code === 11000) {
      const skipped = await CronExecution.create({
        triggerSource,
        status: 'SKIPPED_LOCKED',
        startedAt,
        finishedAt: new Date(),
        durationMs: Date.now() - startedAt.getTime(),
        logs: ['Skipped because another search cycle holds the execution lock.']
      });
      return { status: 'SKIPPED_LOCKED', execution: skipped };
    }
    throw err;
  }

  const execution = await CronExecution.create({
    triggerSource,
    status: 'RUNNING',
    startedAt,
    checkpoint: { lastProcessedStage: 'lock_acquired', processedJobIds: [] },
    logs: [`Started ${triggerSource} search cycle`]
  });

  const errors = [];
  const logs = [`Started ${triggerSource} search cycle`];

  try {
    // Stage 1: Search & deduplicate
    const searchRes = await searchAndStoreJobs({
      settings,
      providerOverrides,
      targetBatchSize: 15
    });

    execution.jobsFetched = searchRes.jobsFetched;
    execution.jobsNew = searchRes.jobsNew;
    execution.jobsDuplicate = searchRes.jobsDuplicate;
    execution.providerStats = searchRes.providerStats;
    execution.checkpoint.lastProcessedStage = 'jobs_fetched';
    logs.push(
      `Fetched ${searchRes.jobsFetched} candidates (${searchRes.jobsNew} new, ${searchRes.jobsDuplicate} duplicates)`
    );
    await execution.save();

    // Stage 2: Pick newly discovered or previously un-analyzed jobs (supports checkpoint resume)
    const pendingJobs = await Job.find({
      $or: [{ status: 'NEW' }, { status: 'ANALYZED', matchScore: { $gte: settings.minMatchScore ?? 75 } }]
    })
      .sort({ discoveredAt: -1 })
      .limit(maxJobsToAnalyze);

    let jobsAnalyzed = 0;
    let draftsGenerated = 0;
    let emailsAutoSent = 0;
    let manualRequiredCount = 0;
    let timedOutEarly = false;
    const autoSendActive = isAutoSendEnabled(settings);

    for (const job of pendingJobs) {
      if (Date.now() - startedAt.getTime() > SOFT_DEADLINE_MS) {
        timedOutEarly = true;
        logs.push('Soft execution deadline reached; saved checkpoint for next cycle.');
        break;
      }

      try {
        if (job.applicationDeadline && new Date(job.applicationDeadline) < new Date()) {
          job.status = 'EXPIRED';
          await job.save();
          continue;
        }
        if (job.matchScore === null || job.matchScore === undefined) {
          await analyzeJobWithAI({ job, profile, settings, gemini });
          jobsAnalyzed++;
        }

        if ((job.matchScore ?? 0) >= (settings.minMatchScore ?? 75)) {
          let contact;
          try {
            contact = await findHiringContact(job, settings, gemini);
          } catch (err) {
            errors.push(`Hiring contact lookup for ${job.title}: ${err.message}`);
            // Leave the job eligible for retry after transient search failures.
            continue;
          }
          if (contact) {
            job.publishedEmail = contact.email;
            job.hiringContactSource = contact.sourceUrl;
            await job.save();
          } else if (job.publishedEmail) {
            logs.push(`No supporting hiring source for ${job.title}. Review recipient manually.`);
          }
          const draftRes = await createEmailDraftForJob({
            job,
            profile,
            settings,
            userId: adminUser?._id || null,
            gemini
          });
          if (!draftRes.alreadyExists) {
            if (draftRes.manualRequired) {
              manualRequiredCount++;
            } else {
              draftsGenerated++;
              if (contact && autoSendActive && adminUser?._id) {
                try {
                  await approveAndSendDraft({
                    draftId: draftRes.draft._id,
                    userId: adminUser._id,
                    settings,
                    useSmtp: shouldAutoUseSmtp(adminUser),
                    mailSenderOverride
                  });
                  emailsAutoSent++;
                } catch (sendErr) {
                  errors.push(`Auto-send for ${job.title}: ${sendErr.message}`);
                }
              }
            }
          }
        }

        execution.checkpoint.processedJobIds.push(String(job._id));
      } catch (jobErr) {
        errors.push(`Job ${job._id} (${job.title}): ${jobErr.message}`);
      }
    }

    execution.jobsAnalyzed = jobsAnalyzed;
    execution.draftsGenerated = draftsGenerated;
    execution.emailsAutoSent = emailsAutoSent;
    execution.manualRequiredCount = manualRequiredCount;
    execution.checkpoint.lastProcessedStage = timedOutEarly ? 'partial_checkpoint' : 'completed';
    execution.errors = errors;
    execution.logs = logs;
    execution.finishedAt = new Date();
    execution.durationMs = execution.finishedAt.getTime() - startedAt.getTime();
    execution.status = timedOutEarly || errors.length > 0 ? 'PARTIAL' : 'COMPLETED';
    await execution.save();

    // Update schedule timestamps
    const intervalMs = (settings.searchIntervalMinutes || 30) * 60 * 1000;
    settings.lastSearchAt = execution.finishedAt;
    settings.nextScheduledSearchAt = new Date(execution.finishedAt.getTime() + intervalMs);
    await settings.save();

    await logActivity({
      level: errors.length ? 'warn' : 'info',
      category: 'cron',
      action: 'search_cycle_finished',
      message: `Search cycle ${execution.status}: ${searchRes.jobsNew} new jobs, ${draftsGenerated} drafts (${emailsAutoSent} auto-sent), ${manualRequiredCount} manual links.`,
      metadata: { executionId: execution._id }
    });

    return { status: execution.status, execution };
  } catch (err) {
    execution.status = 'FAILED';
    execution.errors = [...errors, err.message];
    execution.logs = logs;
    execution.finishedAt = new Date();
    execution.durationMs = execution.finishedAt.getTime() - startedAt.getTime();
    await execution.save();

    await logActivity({
      level: 'error',
      category: 'cron',
      action: 'search_cycle_failed',
      message: `Search cycle failed: ${err.message}`,
      metadata: { executionId: execution._id }
    });

    throw err;
  } finally {
    if (lockAcquired) {
      await ExecutionLock.deleteOne({ lockName: LOCK_NAME, lockedBy: lockOwner }).catch(() => {});
    }
  }
}
