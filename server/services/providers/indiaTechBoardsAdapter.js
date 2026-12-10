import { recordApiUsage } from '../../utils/logger.js';
import { matchesTargetRoleOrTech, normalizeJobRecord } from './normalizer.js';

const GREENHOUSE_INDIA_BOARDS = [
  { company: 'Razorpay', slug: 'razorpaysoftwareprivatelimited', website: 'https://razorpay.com' },
  { company: 'Groww', slug: 'groww', website: 'https://groww.in' },
  { company: 'Coinbase', slug: 'coinbase', website: 'https://www.coinbase.com' }
];

const LEVER_INDIA_BOARDS = [
  { company: 'CRED', slug: 'cred', website: 'https://cred.club' },
  { company: 'Meesho', slug: 'meesho', website: 'https://www.meesho.com' },
  { company: 'Paytm', slug: 'paytm', website: 'https://paytm.com' },
  { company: 'Zeta', slug: 'zeta', website: 'https://www.zeta.tech' }
];

/**
 * Fetches live software engineering & internship postings from official public
 * Greenhouse and Lever JSON APIs of Indian & India-hiring tech companies.
 */
export async function fetchIndiaTechBoardJobs({ roles = [] }) {
  const collected = [];
  const errors = [];

  for (const board of GREENHOUSE_INDIA_BOARDS) {
    try {
      const res = await fetch(
        `https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs?content=true`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000)
        }
      );
      if (!res.ok) {
        errors.push(`${board.company} HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      await recordApiUsage({ provider: 'india_boards', success: true });

      for (const item of data.jobs || []) {
        const loc = item.location?.name || 'unknown';
        const norm = normalizeJobRecord({
          companyName: board.company,
          companyWebsite: board.website,
          title: item.title,
          description: item.content || item.title,
          location: loc,
          postedAt: item.updated_at || null,
          applyUrl: item.absolute_url,
          sourceUrl: item.absolute_url,
          sourceProvider: 'india_boards',
          providerJobId: `gh-${board.slug}-${item.id}`
        });
        if (norm && matchesTargetRoleOrTech(norm, roles)) {
          collected.push(norm);
        }
      }
    } catch (err) {
      errors.push(`${board.company}: ${err.message}`);
    }
  }

  for (const board of LEVER_INDIA_BOARDS) {
    try {
      const res = await fetch(
        `https://api.lever.co/v0/postings/${board.slug}?mode=json`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000)
        }
      );
      if (!res.ok) {
        errors.push(`${board.company} HTTP ${res.status}`);
        continue;
      }
      const list = await res.json();
      await recordApiUsage({ provider: 'india_boards', success: true });

      for (const item of Array.isArray(list) ? list : []) {
        const loc = item.categories?.location || 'unknown';
        const norm = normalizeJobRecord({
          companyName: board.company,
          companyWebsite: board.website,
          title: item.text,
          description: item.descriptionPlain || item.description || item.text,
          location: loc,
          workMode:
            item.workplaceType === 'remote'
              ? 'Remote'
              : item.workplaceType === 'hybrid'
                ? 'Hybrid'
                : 'Onsite',
          postedAt: item.createdAt ? new Date(item.createdAt) : null,
          applyUrl: item.hostedUrl || item.applyUrl,
          sourceUrl: item.hostedUrl,
          sourceProvider: 'india_boards',
          providerJobId: `lever-${board.slug}-${item.id}`
        });
        if (norm && matchesTargetRoleOrTech(norm, roles)) {
          collected.push(norm);
        }
      }
    } catch (err) {
      errors.push(`${board.company}: ${err.message}`);
    }
  }

  return {
    jobs: collected.slice(0, 30),
    ...(errors.length ? { error: errors.join('; ') } : {})
  };
}
