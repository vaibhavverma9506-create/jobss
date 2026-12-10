import { recordApiUsage } from '../../utils/logger.js';
import { matchesTargetRoleOrTech, normalizeJobRecord } from './normalizer.js';

export async function fetchRemotiveJobs({ roles = [] }) {
  try {
    const response = await fetch(
      'https://remotive.com/api/remote-jobs?category=software-dev&limit=25',
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10000)
      }
    );
    if (!response.ok) throw new Error(`Remotive HTTP ${response.status}`);
    const data = await response.json();
    await recordApiUsage({ provider: 'remotive', success: true });

    const normalized = (data.jobs || [])
      .map((item) =>
        normalizeJobRecord({
          companyName: item.company_name || 'unknown',
          title: item.title,
          description: item.description || '',
          location: item.candidate_required_location || 'Remote',
          workMode: 'Remote',
          stipendOrSalary: item.salary || 'unknown',
          postedAt: item.publication_date || null,
          applyUrl: item.url,
          sourceUrl: item.url,
          sourceProvider: 'remotive',
          providerJobId: String(item.id || '')
        })
      )
      .filter(Boolean)
      .filter((job) => matchesTargetRoleOrTech(job, roles));

    return { jobs: normalized.slice(0, 10) };
  } catch (err) {
    await recordApiUsage({ provider: 'remotive', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}

export async function fetchArbeitnowJobs({ roles = [] }) {
  try {
    const response = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Arbeitnow HTTP ${response.status}`);
    const data = await response.json();
    await recordApiUsage({ provider: 'arbeitnow', success: true });

    const normalized = (data.data || [])
      .map((item) =>
        normalizeJobRecord({
          companyName: item.company_name || 'unknown',
          title: item.title,
          description: item.description || '',
          location: item.location || (item.remote ? 'Remote' : 'unknown'),
          workMode: item.remote ? 'Remote' : 'unknown',
          postedAt: item.created_at ? new Date(item.created_at * 1000) : null,
          applyUrl: item.url,
          sourceUrl: item.url,
          sourceProvider: 'arbeitnow',
          providerJobId: String(item.slug || '')
        })
      )
      .filter(Boolean)
      .filter((job) => matchesTargetRoleOrTech(job, roles));

    return { jobs: normalized.slice(0, 10) };
  } catch (err) {
    await recordApiUsage({ provider: 'arbeitnow', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}
