import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { decryptText, encryptText, sha256, timingSafeEqualStrings } from '../utils/crypto.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(base32) {
  const clean = String(base32 || '')
    .toUpperCase()
    .replace(/=+$/g, '')
    .replace(/\s+/g, '');

  let bits = 0;
  let value = 0;
  const bytes = [];

  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error('Invalid Base32 TOTP secret');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Computes an RFC 6238 6-digit TOTP code for a given Base32 secret and 30-second step.
 */
export function generateTotpCode(base32Secret, step = Math.floor(Date.now() / 1000 / 30)) {
  const key = base32Decode(base32Secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));

  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(codeInt % 1_000_000).padStart(6, '0');
}

export function generateTotpSetup(label = 'Vaibhav Verma', issuer = 'CareerPilot AI') {
  const secret = base32Encode(crypto.randomBytes(20));
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedLabel = encodeURIComponent(label);
  const otpauthUrl = `otpauth://totp/${encodedIssuer}:${encodedLabel}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
  return { secret, otpauthUrl };
}

/**
 * Verifies a 6-digit TOTP token against +/-1 30s window and enforces anti-replay step checks.
 */
export function verifyTotpToken(
  base32Secret,
  token,
  { window = 1, lastUsedStep = -1, lastUsedCodeHash = null, nowMs = Date.now() } = {}
) {
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanToken)) {
    return { valid: false, reason: 'invalid_format' };
  }

  const tokenHash = sha256(cleanToken);
  if (lastUsedCodeHash && tokenHash === lastUsedCodeHash) {
    return { valid: false, reason: 'replayed_code' };
  }

  const currentStep = Math.floor(nowMs / 1000 / 30);
  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    if (step <= lastUsedStep) continue;
    const expected = generateTotpCode(base32Secret, step);
    if (timingSafeEqualStrings(expected, cleanToken)) {
      return { valid: true, step, codeHash: tokenHash };
    }
  }

  return { valid: false, reason: 'mismatch' };
}

/**
 * Generates human-readable one-time offline recovery codes (e.g., ABCD-EFGH) and bcrypt hashes.
 */
export function generateRecoveryCodes(count = 8) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plainCodes = [];
  const hashedRecords = [];

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plainCodes.push(formatted);
    hashedRecords.push({
      codeHash: bcrypt.hashSync(formatted, 10),
      used: false,
      usedAt: null
    });
  }

  return { plainCodes, hashedRecords };
}

export async function verifyRecoveryCode(inputCode, recoveryRecords = []) {
  const normalized = String(inputCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(normalized)) {
    return { valid: false, index: -1 };
  }
  const canonical = normalized.includes('-')
    ? normalized
    : `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`;

  for (let i = 0; i < recoveryRecords.length; i++) {
    const rec = recoveryRecords[i];
    if (rec.used) continue;
    const match = await bcrypt.compare(canonical, rec.codeHash);
    if (match) {
      return { valid: true, index: i };
    }
  }
  return { valid: false, index: -1 };
}

function getSecretEncryptionKey() {
  return env.tokenEncryptionKey || env.jwtSecret;
}

export function encryptSecret(plainSecret) {
  return encryptText(plainSecret, getSecretEncryptionKey());
}

export function decryptSecret(cipherSecret) {
  return decryptText(cipherSecret, getSecretEncryptionKey());
}
