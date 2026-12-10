import express from 'express';
import { z } from 'zod';
import { Assignment, Interview } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const InterviewSchema = z.object({
  companyName: z.string().min(1).max(150),
  roleTitle: z.string().min(1).max(150),
  roundName: z.string().max(100).optional(),
  scheduledAt: z.string().nullable().optional(),
  meetingLink: z.string().max(500).optional(),
  location: z.string().max(150).optional(),
  assignmentDeadline: z.string().nullable().optional(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'RESCHEDULED', 'CANCELLED', 'OFFER', 'REJECTED']).optional(),
  notes: z.string().max(2000).optional()
});

const AssignmentSchema = z.object({
  companyName: z.string().min(1).max(150),
  roleTitle: z.string().min(1).max(150),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  submissionLink: z.string().max(500).optional(),
  deadlineAt: z.string().nullable().optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED', 'EXPIRED']).optional(),
  notes: z.string().max(2000).optional()
});

router.get('/interviews', requireAuth, async (_req, res, next) => {
  try {
    const [interviews, assignments] = await Promise.all([
      Interview.find({}).sort({ scheduledAt: 1, createdAt: -1 }).lean(),
      Assignment.find({}).sort({ deadlineAt: 1, createdAt: -1 }).lean()
    ]);
    return res.json({ items: interviews, assignments });
  } catch (err) {
    next(err);
  }
});

router.post('/interviews', requireAuth, async (req, res, next) => {
  try {
    const data = InterviewSchema.parse(req.body);
    const created = await Interview.create({
      ...data,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
      assignmentDeadline: data.assignmentDeadline ? new Date(data.assignmentDeadline) : null
    });
    return res.status(201).json({ interview: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/interviews/:id', requireAuth, async (req, res, next) => {
  try {
    const data = InterviewSchema.partial().parse(req.body);
    const update = { ...data };
    if (data.scheduledAt !== undefined) {
      update.scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    }
    if (data.assignmentDeadline !== undefined) {
      update.assignmentDeadline = data.assignmentDeadline ? new Date(data.assignmentDeadline) : null;
    }
    const updated = await Interview.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
    if (!updated) return res.status(404).json({ error: 'Interview not found' });
    return res.json({ interview: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/interviews/:id', requireAuth, async (req, res, next) => {
  try {
    await Interview.deleteOne({ _id: req.params.id });
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/assignments', requireAuth, async (req, res, next) => {
  try {
    const data = AssignmentSchema.parse(req.body);
    const created = await Assignment.create({
      ...data,
      deadlineAt: data.deadlineAt ? new Date(data.deadlineAt) : null
    });
    return res.status(201).json({ assignment: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/assignments/:id', requireAuth, async (req, res, next) => {
  try {
    const data = AssignmentSchema.partial().parse(req.body);
    const update = { ...data };
    if (data.deadlineAt !== undefined) {
      update.deadlineAt = data.deadlineAt ? new Date(data.deadlineAt) : null;
    }
    const updated = await Assignment.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
    if (!updated) return res.status(404).json({ error: 'Assignment not found' });
    return res.json({ assignment: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/assignments/:id', requireAuth, async (req, res, next) => {
  try {
    await Assignment.deleteOne({ _id: req.params.id });
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
