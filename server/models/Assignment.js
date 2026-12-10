import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', default: null },
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
    interviewId: { type: mongoose.Schema.Types.ObjectId, ref: 'Interview', default: null },
    emailReplyId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailReply', default: null },
    companyName: { type: String, required: true, trim: true },
    roleTitle: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    submissionLink: { type: String, default: '' },
    deadlineAt: { type: Date, default: null, index: true },
    status: {
      type: String,
      enum: ['PENDING', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED', 'EXPIRED'],
      default: 'PENDING',
      index: true
    },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

export const Assignment =
  mongoose.models.Assignment || mongoose.model('Assignment', assignmentSchema);
