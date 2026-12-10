import { recordApiUsage } from '../../utils/logger.js';
import { normalizeUrl, stripHtmlToPlainText } from '../../utils/sanitize.js';
import { matchesTargetRoleOrTech, normalizeJobRecord } from './normalizer.js';

/**
 * Fetches publicly accessible JSON/RSS career endpoints configured by the user.
 * Strictly respects HTTP status codes and never attempts to bypass anti-bot or CAPTCHA gates.
 */
export async function fetchCareerPageJobs({ careerPageUrls = [], roles = [] }) {
  if (!Array.isArray(careerPageUrls) || careerPageUrls.length === 0) {
    return { jobs: [], skipped: 'No careerPageUrls configured' };
  }

  const collected = [];
  const errors = [];

  for (const rawUrl of careerPageUrls.slice(0, 5)) {
    const cleanUrl = normalizeUrl(rawUrl);
    if (!cleanUrl) continue;

    try {
      const response = await fetch(cleanUrl, {
        headers: {
          Accept: 'application/json, application/xml, text/html',
          'User-Agent': 'CareerPilotPersonalAgent/1.0'
        },
        signal: AbortSignal.timeout(8000)
      });

      if (response.status === 403 || response.status === 429) {
        errors.push(`Access restricted (${response.status}) for ${cleanUrl}; skipped per policy`);
        continue;
      }
      if (!response.ok) {
        errors.push(`HTTP ${response.status} for ${cleanUrl}`);
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text();
      await recordApiUsage({ provider: 'career_page', success: true });

      if (contentType.includes('application/json')) {
        const json = JSON.parse(rawText);
        const list = Array.isArray(json) ? json : json.jobs || json.postings || json.data || [];
        for (const item of list.slice(0, 15)) {
          const norm = normalizeJobRecord({
            companyName: item.company || item.companyName || new URL(cleanUrl).hostname,
            companyWebsite: new URL(cleanUrl).origin,
            title: item.title || item.role || '',
            description: item.description || item.content || '',
            location: item.location || 'unknown',
            postedAt: item.postedAt || item.createdAt || item.updated_at || null,
            applyUrl: item.applyUrl || item.absolute_url || item.url || cleanUrl,
            publishedEmail: item.email || '',
            sourceUrl: cleanUrl,
            sourceProvider: 'career_page',
            providerJobId: String(item.id || '')
          });
          if (norm && matchesTargetRoleOrTech(norm, roles)) collected.push(norm);
        }
      } else {
        // Basic RSS / HTML fallback extraction without bypassing any protections
        const plain = stripHtmlToPlainText(rawText);
        if (plain.length > 80) {
          const norm = normalizeJobRecord({
            companyName: new URL(cleanUrl).hostname.replace(/^www\./, ''),
            companyWebsite: new URL(cleanUrl).origin,
            title: 'Career Page Opening (Review Details)',
            description: plain.slice(0, 2000),
            location: 'unknown',
            applyUrl: cleanUrl,
            sourceUrl: cleanUrl,
            sourceProvider: 'career_page',
            providerJobId: cleanUrl
          });
          if (norm && matchesTargetRoleOrTech(norm, roles)) collected.push(norm);
        }
      }
    } catch (err) {
      await recordApiUsage({
        provider: 'career_page',
        success: false,
        errorMessage: err.message
      });
      errors.push(`${cleanUrl}: ${err.message}`);
    }
  }

  return { jobs: collected, errors };
}
