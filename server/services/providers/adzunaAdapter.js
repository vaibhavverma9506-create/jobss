import { env } from '../../config/env.js';
import { recordApiUsage } from '../../utils/logger.js';
import { normalizeJobRecord } from './normalizer.js';

export async function fetchAdzunaJobs({ roles = [], maxAgeDays = 7 }) {
  if (!env.adzunaAppId || !env.adzunaAppKey) {
    return { jobs: [], skipped: 'ADZUNA_APP_ID / ADZUNA_APP_KEY not configured' };
  }

  const what = encodeURIComponent(roles[0] || 'Software Engineer Intern');
  const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${encodeURIComponent(
    env.adzunaAppId
  )}&app_key=${encodeURIComponent(env.adzunaAppKey)}&results_per_page=15&what=${what}&max_days_old=${maxAgeDays}&sort_by=date`;

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Adzuna HTTP ${response.status}`);
    }

    const data = await response.json();
    await recordApiUsage({ provider: 'adzuna', success: true });

    const normalized = (data.results || [])
      .map((item) => {
        const salary =
          item.salary_min || item.salary_max
            ? `₹${item.salary_min || '?'} - ₹${item.salary_max || '?'}`
            : 'unknown';
        return normalizeJobRecord({
          companyName: item.company?.display_name || 'unknown',
          title: item.title,
          description: item.description || '',
          location: item.location?.display_name || 'India',
          stipendOrSalary: salary,
          postedAt: item.created || null,
          applyUrl: item.redirect_url,
          sourceUrl: item.redirect_url,
          sourceProvider: 'adzuna',
          providerJobId: String(item.id || '')
        });
      })
      .filter(Boolean);

    return { jobs: normalized };
  } catch (err) {
    await recordApiUsage({ provider: 'adzuna', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}
