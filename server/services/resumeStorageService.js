import { put, del } from '@vercel/blob';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { Resume } from '../models/index.js';
import { sha256 } from '../utils/crypto.js';

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

function isCloudinaryConfigured() {
  return Boolean(
    env.cloudinaryUrl ||
      (env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret)
  );
}

function getConfiguredCloudinary() {
  if (env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret) {
    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
      secure: true
    });
  } else if (env.cloudinaryUrl) {
    cloudinary.config({ secure: true });
  }
  return cloudinary;
}

function uploadBufferToCloudinary(buffer, publicId) {
  const cld = getConfiguredCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cld.uploader.upload_stream(
      {
        public_id: publicId,
        resource_type: 'raw',
        type: 'private',
        overwrite: true
      },
      (err, result) => {
        if (err) return reject(err);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
}

async function deleteFromOldProvider(existing) {
  if (
    existing.storageProvider === 'cloudinary' &&
    existing.storagePathname &&
    isCloudinaryConfigured()
  ) {
    const cld = getConfiguredCloudinary();
    await cld.uploader
      .destroy(existing.storagePathname, { resource_type: 'raw', type: 'private' })
      .catch(() => {});
  } else if (
    existing.storageProvider === 'vercel_blob' &&
    existing.storageUrl &&
    env.privateStorageToken
  ) {
    await del(existing.storageUrl, { token: env.privateStorageToken }).catch(() => {});
  }
}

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
 * Stores a résumé PDF in Cloudinary (private raw upload), Vercel Blob, or MongoDB binary buffer.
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

  if (isCloudinaryConfigured()) {
    const publicId = `careerpilot/resumes/${Date.now()}-${safeFileName}`;
    const uploaded = await uploadBufferToCloudinary(buffer, publicId);
    storageProvider = 'cloudinary';
    storageUrl = uploaded.secure_url || '';
    storagePathname = uploaded.public_id || publicId;
    fileBuffer = undefined;
  } else if (env.privateStorageToken) {
    const blobPath = `resumes/${Date.now()}-${safeFileName}`;
    const blob = await put(blobPath, buffer, {
      access: 'public',
      contentType: 'application/pdf',
      token: env.privateStorageToken
    });
    storageProvider = 'vercel_blob';
    storageUrl = blob.url;
    storagePathname = blob.pathname;
    fileBuffer = undefined;
  }

  if (isDefault) {
    await Resume.updateMany({}, { $set: { isDefault: false } });
  }

  if (replaceResumeId) {
    const existing = await Resume.findById(replaceResumeId);
    if (!existing) throw new Error('Résumé to replace not found');
    await deleteFromOldProvider(existing);

    existing.name = name || existing.name;
    existing.category = category || existing.category;
    existing.fileName = safeFileName;
    existing.mimeType = 'application/pdf';
    existing.fileSize = buffer.length;
    existing.storageProvider = storageProvider;
    existing.storageUrl = storageUrl;
    existing.storagePathname = storagePathname;
    existing.fileBuffer = fileBuffer;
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

  if (resume.storageProvider === 'cloudinary' && resume.storagePathname) {
    if (!isCloudinaryConfigured()) {
      throw new Error('Cloudinary credentials are required to download stored résumé');
    }
    const cld = getConfiguredCloudinary();
    const expiresAt = Math.floor(Date.now() / 1000) + 120;
    const signedUrl = cld.utils.private_download_url(resume.storagePathname, '', {
      resource_type: 'raw',
      type: 'private',
      expires_at: expiresAt
    });
    const response = await fetch(signedUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch résumé from Cloudinary (${response.status})`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return { resume, buffer: Buffer.from(arrayBuffer) };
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
  await deleteFromOldProvider(resume);
  await Resume.deleteOne({ _id: resumeId });
  return true;
}
