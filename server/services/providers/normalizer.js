import { sha256 } from '../../utils/crypto.js';
import { isValidEmail, normalizeUrl, stripHtmlToPlainText } from '../../utils/sanitize.js';

export function extractPublishedEmail(text, explicitEmail = '') {
  if (explicitEmail && isValidEmail(explicitEmail)) {
    return explicitEmail.trim().toLowerCase();
  }
  if (!text) return '';
  const matches = String(text).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  for (const m of matches) {
    if (isValidEmail(m)) {
      return m.toLowerCase();
    }
  }
  return '';
}

export function inferWorkMode(location = '', description = '', explicit = '') {
  const combined = `${explicit} ${location} ${description}`.toLowerCase();
  if (explicit && ['Remote', 'Hybrid', 'Onsite'].includes(explicit)) return explicit;
  if (/\bremote\b|\bwfh\b|work from home/.test(combined)) return 'Remote';
  if (/\bhybrid\b/.test(combined)) return 'Hybrid';
  if (/\bonsite\b|\bon-site\b|\bin-office\b/.test(combined)) return 'Onsite';
  return 'unknown';
}

export function extractSkillsFromText(text = '') {
  const knownSkills = [
    'Java', 'DSA', 'JavaScript', 'TypeScript', 'React.js', 'React', 'Next.js',
    'Node.js', 'Express.js', 'Express', 'MongoDB', 'REST APIs', 'REST', 'GraphQL',
    'Python', 'SQL', 'PostgreSQL', 'Git', 'GitHub', 'Docker', 'AWS', 'Tailwind',
    'HTML', 'CSS', 'Redux', 'MERN', 'AI', 'LLM', 'GenAI'
  ];
  const lower = String(text).toLowerCase();
  const found = new Set();
  for (const skill of knownSkills) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped.toLowerCase()}([^a-z0-9]|$)`);
    if (regex.test(lower)) {
      found.add(skill);
    }
  }
  return Array.from(found);
}

export function computeJobDedupeHash({ applyUrl, companyName, title }) {
  const cleanUrl = normalizeUrl(applyUrl);
  if (cleanUrl) {
    return sha256(`url:${cleanUrl.toLowerCase()}`);
  }
  const normCompany = String(companyName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const normTitle = String(title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return sha256(`ct:${normCompany}:${normTitle}`);
}

export function normalizeJobRecord(raw) {
  const companyName = stripHtmlToPlainText(raw.companyName || 'unknown') || 'unknown';
  const title = stripHtmlToPlainText(raw.title || 'Software Role') || 'Software Role';
  const description = stripHtmlToPlainText(raw.description || '') || 'No description provided.';
  const applyUrl = normalizeUrl(raw.applyUrl) || normalizeUrl(raw.sourceUrl) || '';
  if (!applyUrl) return null;

  const postedAt = raw.postedAt ? new Date(raw.postedAt) : null;
  const validPostedAt = postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null;

  const applicationDeadline = raw.applicationDeadline ? new Date(raw.applicationDeadline) : null;
  const validDeadline =
    applicationDeadline && !Number.isNaN(applicationDeadline.getTime()) ? applicationDeadline : null;

  const publishedEmail = extractPublishedEmail(description, raw.publishedEmail);
  const skills =
    Array.isArray(raw.requiredSkills) && raw.requiredSkills.length > 0
      ? raw.requiredSkills
      : extractSkillsFromText(`${title} ${description}`);

  return {
    companyName,
    companyWebsite: normalizeUrl(raw.companyWebsite) || 'unknown',
    title,
    description,
    requiredSkills: skills,
    location: stripHtmlToPlainText(raw.location || 'unknown') || 'unknown',
    workMode: inferWorkMode(raw.location, description, raw.workMode),
    stipendOrSalary: stripHtmlToPlainText(raw.stipendOrSalary || 'unknown') || 'unknown',
    experienceRequirement: stripHtmlToPlainText(raw.experienceRequirement || 'unknown') || 'unknown',
    graduationEligibility: stripHtmlToPlainText(raw.graduationEligibility || 'unknown') || 'unknown',
    postedAt: validPostedAt,
    applicationDeadline: validDeadline,
    applyUrl,
    publishedEmail,
    recruiterName: stripHtmlToPlainText(raw.recruiterName || 'unknown') || 'unknown',
    sourceUrl: normalizeUrl(raw.sourceUrl) || applyUrl,
    sourceProvider: raw.sourceProvider,
    providerJobId: String(raw.providerJobId || ''),
    dedupeHash: computeJobDedupeHash({ applyUrl, companyName, title }),
    discoveredAt: new Date()
  };
}

export function isWithinMaxAge(postedAt, maxAgeDays = 7) {
  if (!postedAt) return true; // Keep if posting date is unknown; AI/dashboard marks it cleanly
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  return new Date(postedAt).getTime() >= cutoff;
}

export function isIndiaEligibleJob(job) {
  const loc = String(job.location || '').toLowerCase();
  const desc = String(job.description || '').toLowerCase();

  const indiaPattern =
    /\b(india|remote india|noida|gurugram|gurgaon|delhi|new delhi|ncr|bengaluru|bangalore|hyderabad|pune|lucknow|indore|mumbai|chennai|kolkata|jaipur|ahmedabad|chandigarh|kochi|bhopal|surat|nagpur|coimbatore|thiruvananthapuram|trivandrum|guwahati|bhubaneswar|mohali|faridabad|ghaziabad|zirakpur)\b/i;

  if (indiaPattern.test(loc)) {
    return true;
  }

  const nonIndiaPattern =
    /\b(berlin|hamburg|munich|frankfurt|germany|deutschland|france|paris|lyon|london|manchester|united kingdom|uk|england|scotland|ireland|dublin|united states|usa|us only|u\.s\.|new york|san francisco|seattle|austin|boston|chicago|california|texas|canada|toronto|vancouver|montreal|romania|bucharest|poland|warsaw|krakow|spain|madrid|barcelona|netherlands|amsterdam|europe|eu only|emea|latam|south america|north america|americas|australia|sydney|melbourne|new zealand|auckland|brazil|mexico|japan|tokyo|china|beijing|shanghai|singapore|malaysia|philippines|indonesia|vietnam|thailand|bangkok|korea|seoul|taiwan|uae|dubai|saudi|middle east|israel|tel aviv|italy|milan|sweden|stockholm|switzerland|zurich|norway|denmark|finland|austria|vienna|belgium|portugal|lisbon|czech|prague|hungary|ukraine|russia|armenia|yerevan|south africa|nigeria|kenya|egypt)\b/i;

  if (nonIndiaPattern.test(loc)) {
    return false;
  }

  const restrictedDescPattern =
    /\b(us citizens? only|authorized to work in the (us|u\.s\.|united states)|must (reside|be located) in (the )?(us|usa|uk|canada|europe|eu)|us eastern|est\/pst only|no remote or hybrid|on site in [a-z]+ only)\b/i;

  if (restrictedDescPattern.test(desc)) {
    return false;
  }

  // Allow Remote / Worldwide / Anywhere / Global / APAC jobs when not geo-restricted outside India
  if (
    /\b(remote|worldwide|anywhere|global|apac)\b/i.test(loc) ||
    job.workMode === 'Remote'
  ) {
    return true;
  }

  return false;
}

export function matchesTargetRoleOrTech(job, preferredRoles = []) {
  const title = String(job.title || '').toLowerCase();
  const titleKeywords = [
    'software engineer',
    'software developer',
    'sde',
    'full stack',
    'fullstack',
    'mern',
    'frontend',
    'front-end',
    'backend',
    'back-end',
    'react',
    'node.js',
    'nodejs',
    'javascript',
    'typescript',
    'java developer',
    'python developer',
    'genai',
    'ai engineer',
    'web developer',
    'engineer intern',
    'developer intern',
    'sde intern',
    'fresher'
  ];

  // Reject clearly non-software support/sales/travel roles even if "intern" appears
  const excludeTitle = /\b(travel|consultant|sales|marketing|recruiter|hr|support specialist|legal|accountant|nurse|driver|designer|video editor)\b/;
  if (excludeTitle.test(title)) {
    return false;
  }

  for (const kw of titleKeywords) {
    if (title.includes(kw)) return true;
  }

  for (const role of preferredRoles) {
    const cleanRole = String(role || '').toLowerCase().trim();
    if (cleanRole.length >= 4 && title.includes(cleanRole)) {
      return true;
    }
  }

  return false;
}
