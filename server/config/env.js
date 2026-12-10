import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

/**
 * Centralized application configuration.
 * Note: REQUIRE_APPROVAL and AUTO_SEND are permanently locked in code
 * so no environment override can enable unsupervised sending.
 */
export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',

  mongoUri:
    process.env.MONGO_URI ||
    (process.env.NODE_ENV === 'production' ? '' : 'mongodb://127.0.0.1:27017/ai-job-agent'),

  jwtSecret: process.env.JWT_SECRET || '',
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || '',
  adminEmail: (process.env.ADMIN_EMAIL || 'vaibhav@example.com').toLowerCase().trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  totpIssuer: process.env.TOTP_ISSUER || 'CareerPilot AI',
  totpLabel: process.env.TOTP_LABEL || 'Vaibhav Verma',

  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',

  joobleApiKey: process.env.JOOBLE_API_KEY || '',
  adzunaAppId: process.env.ADZUNA_APP_ID || '',
  adzunaAppKey: process.env.ADZUNA_APP_KEY || '',
  serperApiKey: process.env.SERPER_API_KEY || '',

  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/gmail/callback',

  smtpHost:
    process.env.SMTP_HOST ||
    (process.env.SMTP_USER?.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : ''),
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFromEmail: process.env.SMTP_FROM_EMAIL || '',

  cronSecret: process.env.CRON_SECRET || '',

  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  backendUrl: process.env.BACKEND_URL || 'http://localhost:3000',

  privateStorageToken:
    process.env.BLOB_READ_WRITE_TOKEN || process.env.PRIVATE_STORAGE_TOKEN || '',
  cloudinaryUrl: process.env.CLOUDINARY_URL || '',
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',

  jobSearchInterval: Number(process.env.JOB_SEARCH_INTERVAL) || 30,
  maxDailyEmails: Number(process.env.MAX_DAILY_EMAILS) || 20,
  maxDailyDrafts: Number(process.env.MAX_DAILY_DRAFTS) || 50,
  minMatchScore: Number(process.env.MIN_MATCH_SCORE) || 75,
  jobMaxAgeDays: Number(process.env.JOB_MAX_AGE_DAYS) || 7,

  // Configurable approval vs auto-send (defaults to manual approval unless explicitly configured)
  get requireApproval() {
    return process.env.REQUIRE_APPROVAL !== 'false';
  },
  get autoSend() {
    return process.env.AUTO_SEND === 'true';
  },

  timezone: process.env.TIMEZONE || 'Asia/Kolkata'
};

export function validateCriticalEnv() {
  const warnings = [];
  if (!env.mongoUri) warnings.push('MONGO_URI is not set');
  if (!env.jwtSecret || env.jwtSecret.length < 32) {
    warnings.push('JWT_SECRET should be at least 32 characters');
  }
  if (!env.tokenEncryptionKey || env.tokenEncryptionKey.length < 32) {
    warnings.push('TOKEN_ENCRYPTION_KEY should be at least 32 characters');
  }
  return warnings;
}
