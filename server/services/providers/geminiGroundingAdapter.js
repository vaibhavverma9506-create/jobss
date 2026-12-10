import { env } from '../../config/env.js';
import { geminiService } from '../geminiService.js';
import { normalizeJobRecord } from './normalizer.js';

export async function fetchGeminiGroundedJobs({
  roles = [],
  locations = [],
  maxAgeDays = 7,
  modelName,
  gemini = geminiService
}) {
  if (!env.geminiApiKey && !gemini.clientOverride) {
    return { jobs: [], skipped: 'GEMINI_API_KEY not configured' };
  }

  try {
    const rawJobs = await gemini.searchJobsWithGrounding({
      roles,
      locations,
      maxAgeDays,
      modelName
    });

    const normalized = rawJobs
      .map((item) =>
        normalizeJobRecord({
          companyName: item.companyName,
          companyWebsite: item.companyWebsite,
          title: item.title,
          description: item.description,
          requiredSkills: item.requiredSkills,
          location: item.location,
          workMode: item.workMode,
          stipendOrSalary: item.stipendOrSalary,
          experienceRequirement: item.experienceRequirement,
          graduationEligibility: item.graduationEligibility,
          postedAt: item.postedDate || null,
          applyUrl: item.applyUrl,
          publishedEmail: item.publishedEmail,
          recruiterName: item.recruiterName,
          sourceUrl: item.sourceUrl || item.applyUrl,
          sourceProvider: 'gemini_grounding',
          providerJobId: item.applyUrl
        })
      )
      .filter(Boolean);

    return { jobs: normalized };
  } catch (err) {
    const msg = String(err?.message || err || '');
    const isQuota =
      msg.includes('429') ||
      msg.toLowerCase().includes('resource_exhausted') ||
      msg.toLowerCase().includes('quota');
    return {
      jobs: [],
      quotaLimited: isQuota,
      error: isQuota
        ? 'Google Search grounding quota unavailable on current Gemini tier (429).'
        : msg
    };
  }
}
