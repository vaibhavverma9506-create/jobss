import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Resume, RESUME_CATEGORIES } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import {
  deleteResumeFile,
  getResumeBuffer,
  saveResumeFile
} from '../services/resumeStorageService.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const UploadMetaSchema = z.object({
  name: z.string().min(2).max(100),
  category: z.enum(RESUME_CATEGORIES).default('General Résumé'),
  extractedSummary: z.string().max(4000).optional().default(''),
  isDefault: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  replaceResumeId: z.string().optional().default('')
});

router.get('/', requireAuth, async (_req, res, next) => {
  try {
    const items = await Resume.find({}).sort({ isDefault: -1, updatedAt: -1 }).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/upload', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'PDF résumé file is required' });
    }
    const meta = UploadMetaSchema.parse(req.body);
    const saved = await saveResumeFile({
      name: meta.name,
      category: meta.category,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      buffer: req.file.buffer,
      extractedSummary: meta.extractedSummary,
      isDefault: meta.isDefault,
      replaceResumeId: meta.replaceResumeId || null
    });

    const sanitized = saved.toObject();
    delete sanitized.fileBuffer;
    return res.status(201).json({ resume: sanitized });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/download', requireAuth, async (req, res, next) => {
  try {
    const { resume, buffer } = await getResumeBuffer(req.params.id);
    const inline = req.query.inline === 'true';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${resume.fileName}"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/default', requireAuth, async (req, res, next) => {
  try {
    const existing = await Resume.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Résumé not found' });
    await Resume.updateMany({}, { $set: { isDefault: false } });
    existing.isDefault = true;
    await existing.save();
    return res.json({ resume: existing });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteResumeFile(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
