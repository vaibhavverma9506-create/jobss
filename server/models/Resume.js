import mongoose from 'mongoose';

export const RESUME_CATEGORIES = [
  'Full Stack Developer',
  'Backend Developer',
  'Frontend Developer',
  'Software Engineer',
  'General Résumé'
];

const resumeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: RESUME_CATEGORIES,
      default: 'General Résumé',
      index: true
    },
    fileName: { type: String, required: true },
    mimeType: {
      type: String,
      default: 'application/pdf'
    },
    fileSize: { type: Number, required: true },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'vercel_blob', 'mongodb_buffer'],
      default: 'mongodb_buffer'
    },
    storageUrl: { type: String, default: '' },
    storagePathname: { type: String, default: '' },
    fileBuffer: {
      type: Buffer,
      select: false
    },
    sha256: { type: String, required: true },
    extractedSummary: { type: String, default: '' },
    isDefault: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

export const Resume = mongoose.models.Resume || mongoose.model('Resume', resumeSchema);
