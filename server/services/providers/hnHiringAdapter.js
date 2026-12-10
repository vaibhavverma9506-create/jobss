import { recordApiUsage } from '../../utils/logger.js';
import { stripHtmlToPlainText } from '../../utils/sanitize.js';
import { extractPublishedEmail, normalizeJobRecord } from './normalizer.js';

/**
 * Fetches current-month top-level job postings from Hacker News "Ask HN: Who is hiring?"
 * via the official public Algolia HN Search API. Many postings include direct founder/HR emails.
 */
export async function fetchHnHiringJobs() {
  try {
    const storyRes = await fetch(
      'https://hn.algolia.com/api/v1/search_by_date?query=%22Ask%20HN%3A%20Who%20is%20hiring%22&tags=story&hitsPerPage=3',
      { signal: AbortSignal.timeout(8000) }
    );
    if (!storyRes.ok) throw new Error(`HN story HTTP ${storyRes.status}`);
    const storyData = await storyRes.json();
    const story = (storyData.hits || []).find((s) =>
      /ask hn:\s*who is hiring/i.test(s.title || '')
    );
    if (!story?.objectID) {
      return { jobs: [] };
    }

    const storyId = Number(story.objectID);
    const commentsRes = await fetch(
      `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${storyId}&hitsPerPage=120`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!commentsRes.ok) throw new Error(`HN comments HTTP ${commentsRes.status}`);
    const commentsData = await commentsRes.json();
    await recordApiUsage({ provider: 'hn_hiring', success: true });

    const jobs = [];
    for (const hit of commentsData.hits || []) {
      // Only top-level hiring posts (ignore nested discussion replies)
      if (Number(hit.parent_id) !== storyId) continue;

      // Preserve line breaks at paragraph tags before stripping HTML so header line parses cleanly
      const rawHtml = String(hit.comment_text || '').replace(/<p>|<br\s*\/?>/gi, '\n');
      const plainWithNewlines = rawHtml
        .split('\n')
        .map((line) => stripHtmlToPlainText(line))
        .filter(Boolean)
        .join('\n');
      const plain = plainWithNewlines.replace(/\n+/g, ' ');
      if (plain.length < 40) continue;

      // Exclude "Who wants to be hired?" / candidate self-promotion posts
      if (
        /^location:/i.test(plain) ||
        /\b(willing to relocate|available immediately|looking for (my next|a new|a )?(role|job|opportunity))\b/i.test(
          plain
        )
      ) {
        continue;
      }

      // Must mention India or global remote + software/engineering roles
      const hasIndiaOrGlobal = /\b(india|bengaluru|bangalore|delhi|noida|gurugram|hyderabad|pune|remote.*worldwide|remote.*anywhere|remote.*global)\b/i.test(
        plain
      );
      const hasTechRole = /\b(engineer|developer|intern|full[- ]?stack|backend|frontend|react|node|java|python|software)\b/i.test(
        plain
      );
      if (!hasIndiaOrGlobal || !hasTechRole) continue;

      // Parse typical "Company | Role | Location | ..." header line
      const firstLine = plainWithNewlines.split('\n')[0] || '';
      const segments = firstLine.split('|').map((s) => s.trim()).filter(Boolean);
      const companyName = (segments[0] || `HN Company (${hit.author})`).slice(0, 80);
      const roleGuess = (segments[1] || 'Software Engineer / Developer').slice(0, 100);
      const rawLocSeg =
        segments.find((s) =>
          /\b(india|remote|worldwide|bengaluru|noida|delhi|pune|hyderabad)\b/i.test(s)
        ) || (/\bindia\b/i.test(plain) ? 'India' : 'Remote (India eligible)');
      const locGuess = rawLocSeg.slice(0, 100);

      const publishedEmail = extractPublishedEmail(plain);
      const hnUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;

      const norm = normalizeJobRecord({
        companyName,
        title: roleGuess,
        description: plain.slice(0, 3500),
        location: locGuess,
        postedAt: hit.created_at || null,
        applyUrl: hnUrl,
        publishedEmail,
        sourceUrl: hnUrl,
        sourceProvider: 'hn_hiring',
        providerJobId: String(hit.objectID)
      });

      if (norm) jobs.push(norm);
    }

    return { jobs: jobs.slice(0, 15) };
  } catch (err) {
    await recordApiUsage({ provider: 'hn_hiring', success: false, errorMessage: err.message });
    return { jobs: [], error: err.message };
  }
}
