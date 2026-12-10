import { z } from 'zod';
import { isValidEmail } from '../utils/sanitize.js';

function host(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.hostname : '';
  } catch {
    return '';
  }
}

function belongsTo(name, domain) {
  return name === domain || name.endsWith('.' + domain);
}

function hiringEmail(value) {
  const email = value?.trim().toLowerCase();
  if (!z.string().email().safeParse(email).success || !isValidEmail(email)) return '';
  if (/^(support|privacy|legal|sales|info|abuse|security|press|help|dpo)@/.test(email)) return '';
  return email;
}

// A citation must cover the address itself. Unrelated search results are insufficient.
export function citedContact(text, metadata) {
  const email = hiringEmail(text.trim());
  if (!email) return null;
  const domain = email.split('@')[1];
  for (const support of metadata?.groundingSupports || []) {
    if (support.segment?.text?.trim().toLowerCase() !== email) continue;
    for (const index of support.groundingChunkIndices || []) {
      const web = metadata.groundingChunks?.[index]?.web;
      const source = host(web?.uri);
      // Google often returns a redirect URI with the publisher domain as its title.
      const publisher = source === 'vertexaisearch.cloud.google.com'
        ? host('https://' + web.title) : source;
      if (belongsTo(publisher, domain)) return { email, sourceUrl: web.uri };
    }
  }
  return null;
}

export async function findHiringContact(job, settings, gemini) {
  const email = hiringEmail(job.publishedEmail);
  const domain = email.split('@')[1];
  const posting = job.description || '';
  if (email && job.sourceProvider !== 'gemini_grounding' &&
      belongsTo(host(job.applyUrl), domain) &&
      /^(hr|jobs|careers|hiring|recruitment|talent|recruiting|internships)([._+-][^@]+)?@/.test(email) &&
      posting.toLowerCase().split(/[^a-z0-9._%+@-]+/).some(word => word.replace(/\.$/, '') === email)) {
    return { email, sourceUrl: job.applyUrl };
  }
  if (settings.enabledProviders?.geminiGrounding === false || !gemini.findHiringContact) return null;
  const contact = await gemini.findHiringContact(job, settings.geminiModel);
  if (!contact) return null;
  const employer = contact.email.split('@')[1];
  const matchesSite = [job.companyWebsite, job.applyUrl, job.sourceUrl]
    .some(url => belongsTo(host(url), employer));
  // Board listings often omit the employer website. Require a recognizable
  // company name in the cited domain before using that fallback.
  const company = job.companyName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const brand = employer.split('.')[0].replace(/-/g, '');
  return matchesSite || (brand.length >= 4 && company.startsWith(brand)) ? contact : null;
}
