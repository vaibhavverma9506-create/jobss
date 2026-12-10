import mongoose from 'mongoose';

const applicationSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      index: true
    },
    emailDraftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailDraft',
      default: null
    },
    companyName: { type: String, required: true, trim: true },
    roleTitle: { type: String, required: true, trim: true },
    recipientEmail: { type: String, default: '', trim: true, lowercase: true },
    applyUrl: { type: String, default: '' },
    applicationType: {
      type: String,
      enum: ['EMAIL', 'MANUAL_LINK'],
      default: 'EMAIL'
    },
    dedupeKey: {
      type: String,
      required: true,
      unique: true
    },
    status: {
      type: String,
      enum: ['APPLIED', 'REPLIED', 'INTERVIEW_SCHEDULED', 'ASSIGNMENT_RECEIVED', 'ACCEPTED', 'REJECTED'],
      default: 'APPLIED',
      index: true
    },
    appliedAt: { type: Date, default: Date.now, index: true },
    providerMessageId: { type: String, default: '' },
    threadId: { type: String, default: '' },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

applicationSchema.index({ recipientEmail: 1, companyName: 1, roleTitle: 1 });

export const Application =
  mongoose.models.Application || mongoose.model('Application', applicationSchema);
