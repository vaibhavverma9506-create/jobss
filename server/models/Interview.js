import mongoose from 'mongoose';

const interviewSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', default: null },
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
    emailReplyId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailReply', default: null },
    companyName: { type: String, required: true, trim: true },
    roleTitle: { type: String, required: true, trim: true },
    roundName: { type: String, default: 'Technical / HR Interview', trim: true },
    scheduledAt: { type: Date, default: null, index: true },
    timezone: { type: String, default: 'Asia/Kolkata' },
    meetingLink: { type: String, default: '' },
    location: { type: String, default: 'Online' },
    assignmentDeadline: { type: Date, default: null },
    status: {
      type: String,
      enum: ['SCHEDULED', 'COMPLETED', 'RESCHEDULED', 'CANCELLED', 'OFFER', 'REJECTED'],
      default: 'SCHEDULED',
      index: true
    },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

export const Interview =
  mongoose.models.Interview || mongoose.model('Interview', interviewSchema);
