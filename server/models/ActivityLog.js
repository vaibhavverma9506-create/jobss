import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    level: {
      type: String,
      enum: ['info', 'warn', 'error'],
      default: 'info',
      index: true
    },
    category: {
      type: String,
      enum: ['auth', 'search', 'ai', 'email', 'gmail', 'cron', 'resume', 'settings', 'system'],
      default: 'system',
      index: true
    },
    action: { type: String, required: true },
    message: { type: String, required: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });

export const ActivityLog =
  mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
