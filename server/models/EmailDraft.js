import mongoose from 'mongoose';

export const EMAIL_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'SENDING',
  'SENT',
  'FAILED',
  'DELIVERY_UNKNOWN',
  'REJECTED',
  'REPLIED',
  'INTERVIEW_SCHEDULED',
  'MANUAL_APPLICATION_REQUIRED'
];

const emailDraftSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true
    },
    recipientEmail: {
      type: String,
      default: '',
      trim: true,
      lowercase: true
    },
    recipientName: {
      type: String,
      default: 'Hiring Team',
      trim: true
    },
    companyName: {
      type: String,
      required: true,
      trim: true
    },
    roleTitle: {
      type: String,
      required: true,
      trim: true
    },
    applyUrl: {
      type: String,
      default: ''
    },
    subject: {
      type: String,
      default: '',
      trim: true
    },
    body: {
      type: String,
      default: ''
    },
    recommendedProjects: {
      type: [String],
      default: []
    },
    matchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    resumeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Resume',
      default: null
    },
    resumeName: {
      type: String,
      default: ''
    },
    status: {
      type: String,
      enum: EMAIL_STATUSES,
      default: 'PENDING_APPROVAL',
      index: true
    },
    sourceVerification: {
      sourceProvider: { type: String, default: '' },
      sourceUrl: { type: String, default: '' },
      emailVerifiedFromPosting: { type: Boolean, default: false }
    },
    contentHash: {
      type: String,
      default: ''
    },
    approvedContentHash: {
      type: String,
      default: ''
    },
    approvedAt: { type: Date, default: null },
    sendingClaimedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
    providerType: {
      type: String,
      enum: ['gmail', 'smtp', 'none'],
      default: 'none'
    },
    providerMessageId: { type: String, default: '', index: true },
    threadId: { type: String, default: '', index: true },
    failureReason: { type: String, default: '' },
    deliveryUncertaintyReason: { type: String, default: '' },
    reconciledAt: { type: Date, default: null },
    isFollowUp: { type: Boolean, default: false },
    parentDraftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailDraft',
      default: null
    },
    replyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailReply',
      default: null
    },
    editedAfterGeneration: { type: Boolean, default: false },
    lastEditedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

emailDraftSchema.index({ status: 1, createdAt: -1 });
emailDraftSchema.index({ jobId: 1, isFollowUp: 1 });
emailDraftSchema.index({ recipientEmail: 1, companyName: 1, roleTitle: 1 });

export const EmailDraft =
  mongoose.models.EmailDraft || mongoose.model('EmailDraft', emailDraftSchema);
