import { Job } from '../models/index.js';
import { logActivity } from '../utils/logger.js';
import { fetchJoobleJobs } from './providers/joobleAdapter.js';
import { fetchAdzunaJobs } from './providers/adzunaAdapter.js';
import { fetchHimalayasJobs } from './providers/himalayasAdapter.js';
import {
  fetchArbeitnowJobs,
  fetchJobicyJobs,
  fetchRemoteOkJobs,
  fetchRemotiveJobs
} from './providers/publicBoardsAdapter.js';
import { fetchIndiaTechBoardJobs } from './providers/indiaTechBoardsAdapter.js';
import { fetchHnHiringJobs } from './providers/hnHiringAdapter.js';
import { fetchSerperIndiaJobs } from './providers/serperAdapter.js';
import { fetchCareerPageJobs } from './providers/careerPageAdapter.js';
import { fetchGeminiGroundedJobs } from './providers/geminiGroundingAdapter.js';
import { isIndiaEligibleJob, isWithinMaxAge } from './providers/normalizer.js';
import { geminiService } from './geminiService.js';

async function collectFromEnabledProviders({
  settings,
  providerOverrides = null,
  rolesOverride = null,
  locationsOverride = null,
  gemini = geminiService
}) {
  const roles = rolesOverride?.length
    ? rolesOverride
    : settings?.preferredRoles || ['Software Engineer Intern'];
  const locations = locationsOverride?.length
    ? locationsOverride
    : settings?.preferredLocations || ['Remote India', 'Noida', 'Bengaluru'];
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
    if (enabled.indiaBoards !== false) {
      runAdapter('india_boards', () => fetchIndiaTechBoardJobs({ roles }));
    }
    if (enabled.hnHiring !== false) {
      runAdapter('hn_hiring', () => fetchHnHiringJobs());
    }
    if (enabled.serperSearch !== false) {
      runAdapter('serper_search', () => fetchSerperIndiaJobs({ roles, locations }));
    }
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
    if (enabled.jobicy !== false) {
      runAdapter('jobicy', () => fetchJobicyJobs({ roles }));
    }
    if (enabled.remoteok !== false) {
      runAdapter('remoteok', () => fetchRemoteOkJobs({ roles }));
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
          modelName: settings?.geminiModel,
          gemini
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
        quotaLimited: Boolean(val.quotaLimited),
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

  return { allCandidates, providerStats, maxAgeDays };
}

function filterCandidatesByLocationAndAge(candidates, { maxAgeDays, indiaOnly = true }) {
  return candidates.filter((job) => {
    if (!isWithinMaxAge(job.postedAt, maxAgeDays)) return false;
    if (indiaOnly && !isIndiaEligibleJob(job)) return false;
    return true;
  });
}

async function persistNewJobs(candidates, targetBatchSize = 15) {
  let jobsNew = 0;
  let jobsDuplicate = 0;
  const savedJobs = [];
  const seenInBatch = new Set();

  for (const candidate of candidates) {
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

  return { jobsNew, jobsDuplicate, savedJobs };
}

/**
 * Runs enabled job provider adapters, enforces India-only eligibility (by default),
 * prioritizes jobs posted in last 24h, deduplicates, and persists up to targetBatchSize new jobs.
 */
export async function searchAndStoreJobs({
  settings,
  providerOverrides = null,
  targetBatchSize = 15,
  gemini = geminiService
}) {
  const { allCandidates, providerStats, maxAgeDays } = await collectFromEnabledProviders({
    settings,
    providerOverrides,
    gemini
  });

  const indiaOnly = settings?.indiaOnly !== false;
  const eligibleCandidates = filterCandidatesByLocationAndAge(allCandidates, {
    maxAgeDays,
    indiaOnly
  });

  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  eligibleCandidates.sort((a, b) => {
    const aRecent = a.postedAt && new Date(a.postedAt).getTime() >= oneDayAgo ? 1 : 0;
    const bRecent = b.postedAt && new Date(b.postedAt).getTime() >= oneDayAgo ? 1 : 0;
    if (aRecent !== bRecent) return bRecent - aRecent;
    const aTime = a.postedAt ? new Date(a.postedAt).getTime() : 0;
    const bTime = b.postedAt ? new Date(b.postedAt).getTime() : 0;
    return bTime - aTime;
  });

  const { jobsNew, jobsDuplicate, savedJobs } = await persistNewJobs(
    eligibleCandidates,
    targetBatchSize
  );

  return {
    jobsFetched: allCandidates.length,
    jobsEligibleIndia: eligibleCandidates.length,
    jobsNew,
    jobsDuplicate,
    savedJobs,
    providerStats
  };
}

/**
 * Interactive Gemini-assisted India job search:
 * 1) Fetches live postings from enabled providers (including Indian tech company boards & Search grounding if quota permits)
 * 2) Enforces India-only eligibility & filters by query/location
 * 3) Excludes already-stored jobs BEFORE calling Gemini so quota is only spent on NEW jobs
 * 4) Uses Gemini (standard JSON generation) to rank and score the best real jobs
 */
export async function searchJobsWithGeminiAI({
  settings,
  profile,
  query = '',
  location = '',
  maxJobs = 12,
  gemini = geminiService,
  providerOverrides = null
}) {
  const rolesOverride = query
    ? [query, ...(settings?.preferredRoles || []).slice(0, 3)]
    : null;
  const locationsOverride = location
    ? [location, ...(settings?.preferredLocations || []).slice(0, 3)]
    : null;

  const { allCandidates, providerStats, maxAgeDays } = await collectFromEnabledProviders({
    settings,
    providerOverrides,
    rolesOverride,
    locationsOverride,
    gemini
  });

  const indiaOnly = settings?.indiaOnly !== false;
  let filtered = filterCandidatesByLocationAndAge(allCandidates, {
    maxAgeDays,
    indiaOnly
  });

  if (query.trim()) {
    const terms = query
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((w) => w.length >= 2);
    const queryMatched = filtered.filter((j) => {
      const text = `${j.title} ${j.companyName} ${j.description} ${(j.requiredSkills || []).join(' ')}`.toLowerCase();
      return terms.some((t) => text.includes(t));
    });
    if (queryMatched.length > 0) filtered = queryMatched;
  }

  if (location.trim()) {
    const locTerms = location
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((w) => w.length >= 2);
    const locMatched = filtered.filter((j) => {
      const locText = `${j.location} ${j.workMode}`.toLowerCase();
      return locTerms.some((t) => locText.includes(t));
    });
    if (locMatched.length > 0) filtered = locMatched;
  }

  // Deduplicate in-memory & filter out jobs already stored in MongoDB BEFORE Gemini ranking
  const uniqueMap = new Map();
  for (const c of filtered) {
    if (!uniqueMap.has(c.dedupeHash)) uniqueMap.set(c.dedupeHash, c);
  }
  const dedupedList = Array.from(uniqueMap.values());
  const existingDocs = await Job.find({
    dedupeHash: { $in: dedupedList.map((d) => d.dedupeHash) }
  })
    .select('dedupeHash')
    .lean();
  const existingHashes = new Set(existingDocs.map((d) => d.dedupeHash));
  const unseenCandidates = dedupedList.filter((c) => !existingHashes.has(c.dedupeHash)).slice(0, 25);

  let rankedCandidates = unseenCandidates;
  let geminiRankingUsed = false;
  let geminiError = null;

  if (unseenCandidates.length > 0) {
    try {
      const ranked = await gemini.rankRealJobsForCandidate({
        candidates: unseenCandidates,
        profile,
        query,
        location,
        modelName: settings?.geminiModel
      });

      const enriched = [];
      for (const r of ranked) {
        const item = unseenCandidates[r.index];
        if (!item) continue;
        enriched.push({
          ...item,
          matchScore: r.matchScore,
          matchingSkills: r.matchingSkills,
          missingSkills: r.missingSkills,
          recommendedResumeCategory: r.recommendedResume,
          reasonsToApply: r.reason ? [r.reason] : [],
          applicationPriority:
            r.matchScore >= 80 ? 'HIGH' : r.matchScore >= 60 ? 'MEDIUM' : 'LOW',
          analyzedAt: new Date(),
          status: 'ANALYZED'
        });
      }

      if (enriched.length > 0) {
        rankedCandidates = enriched;
        geminiRankingUsed = true;
      }
    } catch (err) {
      geminiError = err.message;
    }
  }

  const { jobsNew, jobsDuplicate, savedJobs } = await persistNewJobs(
    rankedCandidates,
    Math.min(Number(maxJobs) || 12, 20)
  );

  await logActivity({
    level: 'info',
    category: 'search',
    action: 'gemini_ai_job_search',
    message: `Gemini AI search fetched ${allCandidates.length} jobs (${filtered.length} India-eligible), saved ${jobsNew} new (${jobsDuplicate + existingHashes.size} duplicates).`
  });

  return {
    jobsFetched: allCandidates.length,
    jobsEligibleIndia: filtered.length,
    jobsNew,
    jobsDuplicate: jobsDuplicate + existingHashes.size,
    geminiRankingUsed,
    geminiError,
    groundingStatus: providerStats.gemini_grounding || null,
    providerStats,
    savedJobs
  };
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
