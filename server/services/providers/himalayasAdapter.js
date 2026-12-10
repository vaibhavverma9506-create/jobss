import { recordApiUsage } from '../../utils/logger.js';
import { matchesTargetRoleOrTech, normalizeJobRecord } from './normalizer.js';

export async function fetchHimalayasJobs({ roles = [] }) {
  try {
    const response = await fetch('https://himalayas.app/jobs/api?limit=30', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Himalayas HTTP ${response.status}`);
    }

    const data = await response.json();
    await recordApiUsage({ provider: 'himalayas', success: true });

    const normalized = (data.jobs || [])
      .map((item) =>
        normalizeJobRecord({
          companyName: item.companyName || 'unknown',
          companyWebsite: item.companyUrl || 'unknown',
          title: item.title,
          description: item.description || item.excerpt || '',
          location: Array.isArray(item.locationRestrictions) && item.locationRestrictions.length
            ? item.locationRestrictions.join(', ')
            : 'Remote',
          workMode: 'Remote',
          stipendOrSalary:
            item.minSalary || item.maxSalary
              ? `${item.currency || 'USD'} ${item.minSalary || '?'}-${item.maxSalary || '?'}`
              : 'unknown',
          postedAt: item.pubDate ? new Date(item.pubDate * 1000) : null,
          applyUrl: item.applicationLink || item.guid,
          sourceUrl: item.guid || item.applicationLink,
          sourceProvider: 'himalayas',
          providerJobId: String(item.guid || item.id || '')
        })
      )
      .filter(Boolean)
      .filter((job) => matchesTargetRoleOrTech(job, roles));

    return { jobs: normalized.slice(0, 15) };
  } catch (err) {
    await recordApiUsage({ provider: 'himalayas', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}
