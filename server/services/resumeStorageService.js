import { put, del } from '@vercel/blob';
import { env } from '../config/env.js';
import { Resume } from '../models/index.js';
import { sha256 } from '../utils/crypto.js';

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

export function validatePdfBuffer(buffer, mimeType = '') {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty résumé file');
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error('Résumé PDF exceeds 5 MB limit');
  }
  const header = buffer.subarray(0, 5).toString('utf8');
  if (header !== '%PDF-') {
    throw new Error('Uploaded file is not a valid PDF document');
  }
  if (mimeType && mimeType !== 'application/pdf') {
    throw new Error('Only application/pdf files are allowed');
  }
}

/**
 * Stores a résumé PDF in Vercel Blob (if token configured) or MongoDB binary buffer.
 * Never depends on local ephemeral disk storage.
 */
export async function saveResumeFile({
  name,
  category,
  fileName,
  mimeType,
  buffer,
  extractedSummary = '',
  isDefault = false,
  replaceResumeId = null
}) {
  validatePdfBuffer(buffer, mimeType);

  const fileHash = sha256(buffer);
  const safeFileName = String(fileName || 'resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');

  let storageProvider = 'mongodb_buffer';
  let storageUrl = '';
  let storagePathname = '';
  let fileBuffer = buffer;

  if (env.privateStorageToken) {
    const blobPath = `resumes/${Date.now()}-${safeFileName}`;
    const blob = await put(blobPath, buffer, {
      access: 'public',
      contentType: 'application/pdf',
      token: env.privateStorageToken
    });
    storageProvider = 'vercel_blob';
    storageUrl = blob.url;
    storagePathname = blob.pathname;
    // Keep buffer out of DB if offloaded to Vercel Blob
    fileBuffer = undefined;
  }

  if (isDefault) {
    await Resume.updateMany({}, { $set: { isDefault: false } });
  }

  if (replaceResumeId) {
    const existing = await Resume.findById(replaceResumeId);
    if (!existing) throw new Error('Résumé to replace not found');
    if (existing.storageProvider === 'vercel_blob' && existing.storageUrl && env.privateStorageToken) {
      await del(existing.storageUrl, { token: env.privateStorageToken }).catch(() => {});
    }
    existing.name = name || existing.name;
    existing.category = category || existing.category;
    existing.fileName = safeFileName;
    existing.mimeType = 'application/pdf';
    existing.fileSize = buffer.length;
    existing.storageProvider = storageProvider;
    existing.storageUrl = storageUrl;
    existing.storagePathname = storagePathname;
    if (fileBuffer) existing.fileBuffer = fileBuffer;
    existing.sha256 = fileHash;
    if (extractedSummary) existing.extractedSummary = extractedSummary;
    if (typeof isDefault === 'boolean') existing.isDefault = isDefault;
    await existing.save();
    return existing;
  }

  const doc = await Resume.create({
    name,
    category,
    fileName: safeFileName,
    mimeType: 'application/pdf',
    fileSize: buffer.length,
    storageProvider,
    storageUrl,
    storagePathname,
    fileBuffer,
    sha256: fileHash,
    extractedSummary,
    isDefault
  });

  return doc;
}

/**
 * Retrieves the PDF Buffer from persistent storage for preview or email attachment.
 */
export async function getResumeBuffer(resumeId) {
  const resume = await Resume.findById(resumeId).select('+fileBuffer');
  if (!resume) {
    throw new Error('Selected résumé not found');
  }

  if (resume.storageProvider === 'mongodb_buffer' && resume.fileBuffer) {
    return { resume, buffer: Buffer.from(resume.fileBuffer) };
  }

  if (resume.storageProvider === 'vercel_blob' && resume.storageUrl) {
    const response = await fetch(resume.storageUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch résumé from blob storage (${response.status})`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return { resume, buffer: Buffer.from(arrayBuffer) };
  }

  throw new Error('Résumé binary content is unavailable in storage');
}

export async function deleteResumeFile(resumeId) {
  const resume = await Resume.findById(resumeId);
  if (!resume) throw new Error('Résumé not found');
  if (resume.storageProvider === 'vercel_blob' && resume.storageUrl && env.privateStorageToken) {
    await del(resume.storageUrl, { token: env.privateStorageToken }).catch(() => {});
  }
  await Resume.deleteOne({ _id: resumeId });
  return true;
}
