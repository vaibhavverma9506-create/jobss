import crypto from 'node:crypto';
import { google } from 'googleapis';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { decryptText, encryptText } from '../utils/crypto.js';
import { recordApiUsage } from '../utils/logger.js';
import { sanitizeEmailHeader } from '../utils/sanitize.js';

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email'
];

export class UncertainDeliveryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UncertainDeliveryError';
    this.isUncertain = true;
  }
}

export function createOAuth2Client() {
  if (!env.googleClientId || !env.googleClientSecret) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured');
  }
  return new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    env.googleRedirectUri
  );
}

export function generateGmailAuthUrl(stateToken) {
  const oauth2Client = createOAuth2Client();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GMAIL_SCOPES,
    state: stateToken
  });
}

export async function handleGmailOAuthCallback({ code, userId }) {
  const oauth2Client = createOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
  const { data: userInfo } = await oauth2.userinfo.get();

  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const encryptedAccess = tokens.access_token ? encryptText(tokens.access_token) : '';
  const encryptedRefresh = tokens.refresh_token
    ? encryptText(tokens.refresh_token)
    : user.gmailOAuth?.encryptedRefreshToken || '';

  user.gmailConnected = true;
  user.gmailEmail = userInfo?.email || user.gmailEmail || '';
  user.gmailOAuth = {
    encryptedAccessToken: encryptedAccess,
    encryptedRefreshToken: encryptedRefresh,
    expiryDate: tokens.expiry_date || 0,
    scope: tokens.scope || GMAIL_SCOPES.join(' '),
    connectedAt: new Date()
  };
  await user.save();

  return { gmailConnected: true, gmailEmail: user.gmailEmail };
}

export async function disconnectGmail(userId) {
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  try {
    if (user.gmailOAuth?.encryptedAccessToken) {
      const oauth2Client = createOAuth2Client();
      const accessToken = decryptText(user.gmailOAuth.encryptedAccessToken);
      if (accessToken) await oauth2Client.revokeToken(accessToken).catch(() => {});
    }
  } catch {
    // Ignore revoke errors during disconnect
  }

  user.gmailConnected = false;
  user.gmailEmail = '';
  user.gmailOAuth = {
    encryptedAccessToken: '',
    encryptedRefreshToken: '',
    expiryDate: 0,
    scope: '',
    connectedAt: null
  };
  await user.save();
  return { gmailConnected: false };
}

export async function getAuthorizedGmailClient(userId) {
  const user = await User.findById(userId);
  if (!user || !user.gmailConnected || !user.gmailOAuth?.encryptedRefreshToken) {
    throw new Error('Gmail account is not connected. Connect Gmail in Settings first.');
  }

  const oauth2Client = createOAuth2Client();
  const accessToken = user.gmailOAuth.encryptedAccessToken
    ? decryptText(user.gmailOAuth.encryptedAccessToken)
    : '';
  const refreshToken = decryptText(user.gmailOAuth.encryptedRefreshToken);

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: user.gmailOAuth.expiryDate || 0
  });

  oauth2Client.on('tokens', async (newTokens) => {
    try {
      const update = {};
      if (newTokens.access_token) {
        update['gmailOAuth.encryptedAccessToken'] = encryptText(newTokens.access_token);
      }
      if (newTokens.refresh_token) {
        update['gmailOAuth.encryptedRefreshToken'] = encryptText(newTokens.refresh_token);
      }
      if (newTokens.expiry_date) {
        update['gmailOAuth.expiryDate'] = newTokens.expiry_date;
      }
      if (Object.keys(update).length > 0) {
        await User.updateOne({ _id: userId }, { $set: update });
      }
    } catch (err) {
      console.error('[Gmail token refresh persist error]', err.message);
    }
  });

  return {
    gmail: google.gmail({ version: 'v1', auth: oauth2Client }),
    senderEmail: user.gmailEmail || user.email
  };
}

export function buildMimeMessageWithAttachment({ from, to, subject, body, attachment }) {
  const boundary = `----=_Part_${crypto.randomBytes(12).toString('hex')}`;
  const cleanFrom = sanitizeEmailHeader(from);
  const cleanTo = sanitizeEmailHeader(to);
  const cleanSubject = sanitizeEmailHeader(subject);
  const encodedSubject = `=?UTF-8?B?${Buffer.from(cleanSubject, 'utf8').toString('base64')}?=`;

  const lines = [
    `From: ${cleanFrom}`,
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(body, 'utf8').toString('base64'),
    ''
  ];

  if (attachment?.buffer && attachment?.fileName) {
    const safeFileName = sanitizeEmailHeader(attachment.fileName).replace(/"/g, '');
    const b64File = attachment.buffer.toString('base64').replace(/(.{76})/g, '$1\r\n');
    lines.push(
      `--${boundary}`,
      `Content-Type: application/pdf; name="${safeFileName}"`,
      `Content-Disposition: attachment; filename="${safeFileName}"`,
      'Content-Transfer-Encoding: base64',
      '',
      b64File,
      ''
    );
  }

  lines.push(`--${boundary}--`);
  const raw = lines.join('\r\n');
  return Buffer.from(raw, 'utf8').toString('base64url');
}

function isNetworkOrTimeoutUncertainty(err) {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(err?.status || err?.response?.status || 0);
  const msg = String(err?.message || '').toLowerCase();
  if (
    ['ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED', 'ENETUNREACH', 'ESOCKETTIMEDOUT'].includes(code)
  ) {
    return true;
  }
  if (status >= 500 || status === 408) return true;
  if (msg.includes('timeout') || msg.includes('network') || msg.includes('socket hang up')) {
    return true;
  }
  return false;
}

export async function sendEmailViaGmail({ userId, to, subject, body, attachment }) {
  const { gmail, senderEmail } = await getAuthorizedGmailClient(userId);
  const raw = buildMimeMessageWithAttachment({
    from: senderEmail,
    to,
    subject,
    body,
    attachment
  });

  try {
    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw }
    });
    await recordApiUsage({ provider: 'gmail', success: true });
    return {
      providerType: 'gmail',
      providerMessageId: res.data.id || '',
      threadId: res.data.threadId || ''
    };
  } catch (err) {
    await recordApiUsage({ provider: 'gmail', success: false, errorMessage: err.message });
    if (isNetworkOrTimeoutUncertainty(err)) {
      throw new UncertainDeliveryError(
        `Gmail API response uncertain (${err.message}). Reconcile before resending.`
      );
    }
    throw err;
  }
}

export async function sendEmailViaSmtp({ to, subject, body, attachment }) {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    throw new Error('SMTP credentials are not configured');
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });

  try {
    const info = await transporter.sendMail({
      from: env.smtpFromEmail || env.smtpUser,
      to,
      subject,
      text: body,
      attachments: attachment
        ? [
            {
              filename: attachment.fileName,
              content: attachment.buffer,
              contentType: 'application/pdf'
            }
          ]
        : []
    });
    return {
      providerType: 'smtp',
      providerMessageId: info.messageId || '',
      threadId: ''
    };
  } catch (err) {
    if (isNetworkOrTimeoutUncertainty(err)) {
      throw new UncertainDeliveryError(
        `SMTP delivery uncertain (${err.message}). Reconcile before resending.`
      );
    }
    throw err;
  }
}

/**
 * Checks Gmail Sent folder to reconcile an uncertain delivery before allowing a retry.
 */
export async function reconcileGmailDelivery({ userId, recipientEmail, subject }) {
  const { gmail } = await getAuthorizedGmailClient(userId);
  const query = `in:sent to:${recipientEmail} subject:"${subject.replace(/"/g, '')}"`;
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults: 5
  });
  const messages = res.data.messages || [];
  if (messages.length > 0) {
    return {
      foundInSent: true,
      providerMessageId: messages[0].id,
      threadId: messages[0].threadId || ''
    };
  }
  return { foundInSent: false };
}

/**
 * Fetches recent inbound HR replies & bounce notifications from Gmail.
 */
export async function fetchRecentGmailReplies({ userId, maxResults = 25 }) {
  const { gmail, senderEmail } = await getAuthorizedGmailClient(userId);
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: '-in:sent newer_than:14d (interview OR assignment OR resume OR application OR opportunity OR "mailer-daemon" OR "delivery status")',
    maxResults
  });

  const messageRefs = res.data.messages || [];
  const results = [];

  for (const ref of messageRefs) {
    const full = await gmail.users.messages.get({
      userId: 'me',
      id: ref.id,
      format: 'full'
    });
    const payload = full.data.payload || {};
    const headers = payload.headers || [];
    const getHeader = (name) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

    const fromHeader = getHeader('From');
    const subject = getHeader('Subject');
    const dateHeader = getHeader('Date');
    const fromMatch = fromHeader.match(/^(.*)<([^>]+)>$/);
    const fromName = fromMatch ? fromMatch[1].replace(/"/g, '').trim() : '';
    const fromEmail = (fromMatch ? fromMatch[2] : fromHeader).trim().toLowerCase();

    if (fromEmail === senderEmail.toLowerCase()) continue;

    const bodyText = extractPlainBodyFromPayload(payload) || full.data.snippet || '';
    const isBounced =
      /mailer-daemon|postmaster|delivery status/i.test(fromEmail) ||
      /delivery incomplete|address not found|undeliverable|bounced/i.test(
        `${subject} ${bodyText}`
      );

    results.push({
      gmailMessageId: full.data.id,
      threadId: full.data.threadId || '',
      fromEmail,
      fromName,
      subject,
      snippet: full.data.snippet || '',
      bodyText: bodyText.slice(0, 8000),
      receivedAt: dateHeader ? new Date(dateHeader) : new Date(Number(full.data.internalDate) || Date.now()),
      isBounced
    });
  }

  return results;
}

function extractPlainBodyFromPayload(payload) {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64url').toString('utf8');
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const text = extractPlainBodyFromPayload(part);
      if (text) return text;
    }
  }
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64url').toString('utf8');
  }
  return '';
}
