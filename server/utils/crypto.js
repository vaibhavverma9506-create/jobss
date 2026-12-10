import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';

function getKeyBuffer(secret = env.tokenEncryptionKey) {
  if (!secret) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not configured');
  }
  // Derive a deterministic 32-byte key via SHA-256 so hex or arbitrary high-entropy strings work safely
  return crypto.createHash('sha256').update(String(secret)).digest();
}

/**
 * Encrypts sensitive strings (such as Gmail OAuth tokens) using AES-256-GCM.
 */
export function encryptText(plainText, secret = env.tokenEncryptionKey) {
  if (!plainText) return '';
  const key = getKeyBuffer(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM payloads.
 */
export function decryptText(cipherPayload, secret = env.tokenEncryptionKey) {
  if (!cipherPayload) return '';
  const parts = String(cipherPayload).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token payload format');
  }
  const [ivHex, tagHex, encHex] = parts;
  const key = getKeyBuffer(secret);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
