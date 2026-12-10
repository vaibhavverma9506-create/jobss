import { env } from '../../config/env.js';
import { recordApiUsage } from '../../utils/logger.js';
import { normalizeJobRecord } from './normalizer.js';

export async function fetchJoobleJobs({ roles = [], locations = [] }) {
  if (!env.joobleApiKey) {
    return { jobs: [], skipped: 'JOOBLE_API_KEY not configured' };
  }

  const keywords = roles.slice(0, 3).join(' OR ') || 'Software Engineer Intern';
  const location = locations.includes('India') ? 'India' : (locations[0] || 'India');

  try {
    const response = await fetch(`https://jooble.org/api/${env.joobleApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keywords,
        location,
        page: 1
      }),
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Jooble HTTP ${response.status}`);
    }

    const data = await response.json();
    await recordApiUsage({ provider: 'jooble', success: true });

    const normalized = (data.jobs || [])
      .slice(0, 15)
      .map((item) =>
        normalizeJobRecord({
          companyName: item.company || 'unknown',
          title: item.title,
          description: item.snippet || '',
          location: item.location || location,
          stipendOrSalary: item.salary || 'unknown',
          postedAt: item.updated || null,
          applyUrl: item.link,
          sourceUrl: item.link,
          sourceProvider: 'jooble',
          providerJobId: String(item.id || '')
        })
      )
      .filter(Boolean);

    return { jobs: normalized };
  } catch (err) {
    await recordApiUsage({ provider: 'jooble', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}
