import mongoose from 'mongoose';

const cronExecutionSchema = new mongoose.Schema(
  {
    triggerSource: {
      type: String,
      enum: ['cron-job.org', 'manual', 'vercel', 'local'],
      default: 'cron-job.org'
    },
    status: {
      type: String,
      enum: ['RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'SKIPPED_LOCKED', 'SKIPPED_PAUSED'],
      default: 'RUNNING',
      index: true
    },
    startedAt: { type: Date, default: Date.now, index: true },
    finishedAt: { type: Date, default: null },
    durationMs: { type: Number, default: 0 },
    jobsFetched: { type: Number, default: 0 },
    jobsNew: { type: Number, default: 0 },
    jobsDuplicate: { type: Number, default: 0 },
    jobsAnalyzed: { type: Number, default: 0 },
    draftsGenerated: { type: Number, default: 0 },
    emailsAutoSent: { type: Number, default: 0 },
    manualRequiredCount: { type: Number, default: 0 },
    checkpoint: {
      lastProcessedStage: { type: String, default: 'init' },
      processedJobIds: { type: [String], default: [] },
      resumedFromCheckpoint: { type: Boolean, default: false }
    },
    providerStats: { type: mongoose.Schema.Types.Mixed, default: {} },
    errors: { type: [String], default: [] },
    logs: { type: [String], default: [] }
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

export const CronExecution =
  mongoose.models.CronExecution || mongoose.model('CronExecution', cronExecutionSchema);
