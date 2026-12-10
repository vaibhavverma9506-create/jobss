import { env } from '../../config/env.js';
import { recordApiUsage } from '../../utils/logger.js';
import { extractPublishedEmail, normalizeJobRecord } from './normalizer.js';

function parseSerperTitleAndCompany(rawTitle, link) {
  const title = String(rawTitle || '').trim();
  const atMatch = title.match(/^(.+?)\s+at\s+([^|-–—]+)/i);
  if (atMatch) {
    return {
      roleTitle: atMatch[1].trim().slice(0, 120),
      companyName: atMatch[2].replace(/,\s*(India|Pune|Noida|Bengaluru|Delhi).*$/i, '').trim().slice(0, 80)
    };
  }
  const parts = title.split(/\s[-|–—]\s/);
  const roleTitle = (parts[0] || title).trim().slice(0, 120);
  let companyCandidate = (parts[1] || '').trim();
  if (!companyCandidate || /^(google|linkedin|indeed|internshala|glassdoor|india|naukri)$/i.test(companyCandidate)) {
    companyCandidate = new URL(link).hostname.replace(/^www\./, '');
  }
  return {
    roleTitle,
    companyName: companyCandidate.slice(0, 80)
  };
}

/**
 * Queries Google Search index legally via Serper.dev API (2,500 free queries/month)
 * across Internshala, Indeed India, LinkedIn Jobs, Glassdoor India, and public HR email posts.
 * Never bypasses CAPTCHAs or login walls.
 */
export async function fetchSerperIndiaJobs({ roles = [], locations = [] }) {
  if (!env.serperApiKey) {
    return { jobs: [], skipped: 'SERPER_API_KEY not configured' };
  }

  const primaryRole = roles[0] || 'Software Engineer Intern';
  const primaryLoc =
    locations.find((l) => /noida|gurugram|delhi|bengaluru|india/i.test(l)) || 'India';

  const queries = [
    `(${primaryRole} OR "Full Stack Developer Intern" OR "SDE Intern") ${primaryLoc} (site:internshala.com OR site:in.indeed.com OR site:linkedin.com/jobs OR site:glassdoor.co.in)`,
    `("Software Engineer Intern" OR "Full Stack Intern" OR "React Developer Intern" OR "Node.js Intern") India ("hr@" OR "careers@" OR "jobs@" OR "apply@") -site:youtube.com`
  ];

  const collected = [];
  const errors = [];

  for (const q of queries) {
    try {
      const response = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'X-API-KEY': env.serperApiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          q,
          gl: 'in',
          hl: 'en',
          num: 10,
          tbs: 'qdr:w' // Past 7 days
        }),
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) {
        throw new Error(`Serper HTTP ${response.status}`);
      }

      const data = await response.json();
      await recordApiUsage({ provider: 'serper_search', success: true });

      for (const item of data.organic || []) {
        const snippet = item.snippet || '';
        const title = item.title || 'Software Engineer Role';
        const link = item.link || '';
        if (!link) continue;

        // Skip generic job-count roundup pages (e.g., "281 full stack developer jobs")
        if (/^\d+\s+.*(jobs|vacancies|openings)/i.test(title)) continue;

        const { roleTitle, companyName } = parseSerperTitleAndCompany(title, link);
        const publishedEmail = extractPublishedEmail(`${title} ${snippet}`);
        const norm = normalizeJobRecord({
          companyName,
          title: roleTitle,
          description: `${title}\n${snippet}`,
          location: 'India',
          postedAt: item.date || new Date(),
          applyUrl: link,
          publishedEmail,
          sourceUrl: link,
          sourceProvider: 'serper_search',
          providerJobId: link
        });

        if (norm) collected.push(norm);
      }
    } catch (err) {
      await recordApiUsage({
        provider: 'serper_search',
        success: false,
        errorMessage: err.message
      });
      errors.push(err.message);
    }
  }

  return {
    jobs: collected.slice(0, 15),
    ...(errors.length ? { error: errors.join('; ') } : {})
  };
}
