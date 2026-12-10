import mongoose from 'mongoose';

const apiUsageSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: [
        'gemini',
        'jooble',
        'adzuna',
        'himalayas',
        'remotive',
        'arbeitnow',
        'jobicy',
        'remoteok',
        'india_boards',
        'hn_hiring',
        'serper_search',
        'gmail',
        'career_page'
      ],
      required: true
    },
    dateKey: {
      type: String,
      required: true
    },
    requestCount: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    errorCount: { type: Number, default: 0 },
    quotaExceededCount: { type: Number, default: 0 },
    tokensInput: { type: Number, default: 0 },
    tokensOutput: { type: Number, default: 0 },
    lastError: { type: String, default: '' },
    lastCalledAt: { type: Date, default: null }
  },
  { timestamps: true }
);

apiUsageSchema.index({ provider: 1, dateKey: 1 }, { unique: true });

export const APIUsage =
  mongoose.models.APIUsage || mongoose.model('APIUsage', apiUsageSchema);
