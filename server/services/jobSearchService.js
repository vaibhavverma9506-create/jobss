import { Job } from '../models/index.js';
import { logActivity } from '../utils/logger.js';
import { fetchJoobleJobs } from './providers/joobleAdapter.js';
import { fetchAdzunaJobs } from './providers/adzunaAdapter.js';
import { fetchHimalayasJobs } from './providers/himalayasAdapter.js';
import { fetchArbeitnowJobs, fetchRemotiveJobs } from './providers/publicBoardsAdapter.js';
import { fetchCareerPageJobs } from './providers/careerPageAdapter.js';
import { fetchGeminiGroundedJobs } from './providers/geminiGroundingAdapter.js';
import { isWithinMaxAge } from './providers/normalizer.js';

/**
 * Runs enabled job provider adapters, prioritizes jobs posted in last 24h,
 * deduplicates against existing MongoDB records, and persists up to targetBatchSize new jobs.
 */
export async function searchAndStoreJobs({
  settings,
  providerOverrides = null,
  targetBatchSize = 15
}) {
  const roles = settings?.preferredRoles || ['Software Engineer Intern'];
  const locations = settings?.preferredLocations || ['Remote India', 'Noida', 'Bengaluru'];
  const maxAgeDays = settings?.jobMaxAgeDays || 7;
  const enabled = settings?.enabledProviders || {};

  const tasks = [];
  const providerNames = [];

  const runAdapter = (name, fn) => {
    providerNames.push(name);
    tasks.push(fn());
  };

  if (providerOverrides) {
    for (const [name, fn] of Object.entries(providerOverrides)) {
      runAdapter(name, fn);
    }
  } else {
    if (enabled.jooble !== false) {
      runAdapter('jooble', () => fetchJoobleJobs({ roles, locations }));
    }
    if (enabled.adzuna !== false) {
      runAdapter('adzuna', () => fetchAdzunaJobs({ roles, maxAgeDays }));
    }
    if (enabled.himalayas !== false) {
      runAdapter('himalayas', () => fetchHimalayasJobs({ roles }));
    }
    if (enabled.remotive !== false) {
      runAdapter('remotive', () => fetchRemotiveJobs({ roles }));
    }
    if (enabled.arbeitnow !== false) {
      runAdapter('arbeitnow', () => fetchArbeitnowJobs({ roles }));
    }
    if (enabled.careerPages) {
      runAdapter('career_page', () =>
        fetchCareerPageJobs({ careerPageUrls: settings?.careerPageUrls || [], roles })
      );
    }
    if (enabled.geminiGrounding !== false) {
      runAdapter('gemini_grounding', () =>
        fetchGeminiGroundedJobs({
          roles,
          locations,
          maxAgeDays,
          modelName: settings?.geminiModel
        })
      );
    }
  }

  const settled = await Promise.allSettled(tasks);
  const providerStats = {};
  const allCandidates = [];

  settled.forEach((result, idx) => {
    const name = providerNames[idx];
    if (result.status === 'fulfilled') {
      const val = result.value || {};
      providerStats[name] = {
        fetched: (val.jobs || []).length,
        skipped: val.skipped || null,
        error: val.error || null
      };
      if (Array.isArray(val.jobs)) {
        allCandidates.push(...val.jobs);
      }
    } else {
      providerStats[name] = {
        fetched: 0,
        error: result.reason?.message || 'Adapter failed'
      };
    }
  });

  // Filter by max age and sort so jobs posted within last 24 hours come first
  const recentCandidates = allCandidates.filter((j) => isWithinMaxAge(j.postedAt, maxAgeDays));
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  recentCandidates.sort((a, b) => {
    const aRecent = a.postedAt && new Date(a.postedAt).getTime() >= oneDayAgo ? 1 : 0;
    const bRecent = b.postedAt && new Date(b.postedAt).getTime() >= oneDayAgo ? 1 : 0;
    if (aRecent !== bRecent) return bRecent - aRecent;
    const aTime = a.postedAt ? new Date(a.postedAt).getTime() : 0;
    const bTime = b.postedAt ? new Date(b.postedAt).getTime() : 0;
    return bTime - aTime;
  });

  let jobsNew = 0;
  let jobsDuplicate = 0;
  const savedJobs = [];
  const seenInBatch = new Set();

  for (const candidate of recentCandidates) {
    if (jobsNew >= targetBatchSize) break;
    if (seenInBatch.has(candidate.dedupeHash)) {
      jobsDuplicate++;
      continue;
    }
    seenInBatch.add(candidate.dedupeHash);

    const existing = await Job.findOne({
      $or: [
        { dedupeHash: candidate.dedupeHash },
        { applyUrl: candidate.applyUrl },
        ...(candidate.providerJobId
          ? [{ sourceProvider: candidate.sourceProvider, providerJobId: candidate.providerJobId }]
          : []),
        {
          companyName: { $regex: `^${escapeRegex(candidate.companyName)}$`, $options: 'i' },
          title: { $regex: `^${escapeRegex(candidate.title)}$`, $options: 'i' }
        }
      ]
    }).lean();

    if (existing) {
      jobsDuplicate++;
      continue;
    }

    try {
      const created = await Job.create(candidate);
      savedJobs.push(created);
      jobsNew++;
    } catch (err) {
      if (err.code === 11000) {
        jobsDuplicate++;
      } else {
        await logActivity({
          level: 'warn',
          category: 'search',
          action: 'job_insert_error',
          message: `Failed saving job ${candidate.title}: ${err.message}`
        });
      }
    }
  }

  return {
    jobsFetched: allCandidates.length,
    jobsEligibleAge: recentCandidates.length,
    jobsNew,
    jobsDuplicate,
    savedJobs,
    providerStats
  };
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
