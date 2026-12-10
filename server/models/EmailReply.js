import mongoose from 'mongoose';

export const REPLY_CATEGORIES = [
  'Interview Invitation',
  'Assignment Received',
  'Résumé Requested',
  'Application Accepted',
  'Application Rejected',
  'General Response',
  'Follow-up Required',
  'Bounced'
];

const emailReplySchema = new mongoose.Schema(
  {
    gmailMessageId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    threadId: {
      type: String,
      default: '',
      index: true
    },
    emailDraftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailDraft',
      default: null,
      index: true
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      default: null
    },
    companyName: { type: String, default: 'unknown' },
    roleTitle: { type: String, default: 'unknown' },
    fromEmail: { type: String, required: true, lowercase: true, trim: true },
    fromName: { type: String, default: '' },
    subject: { type: String, default: '' },
    snippet: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    receivedAt: { type: Date, default: Date.now, index: true },
    category: {
      type: String,
      enum: REPLY_CATEGORIES,
      default: 'General Response',
      index: true
    },
    isBounced: { type: Boolean, default: false },
    aiSummary: { type: String, default: '' },
    extractedDetails: {
      interviewDate: { type: String, default: '' },
      meetingLink: { type: String, default: '' },
      assignmentDeadline: { type: String, default: '' },
      submissionLink: { type: String, default: '' }
    },
    suggestedReplySubject: { type: String, default: '' },
    suggestedReplyBody: { type: String, default: '' },
    suggestedDraftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmailDraft',
      default: null
    },
    processedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

export const EmailReply =
  mongoose.models.EmailReply || mongoose.model('EmailReply', emailReplySchema);
