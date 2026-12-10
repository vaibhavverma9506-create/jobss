import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true },
    companyWebsite: { type: String, default: 'unknown', trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    requiredSkills: { type: [String], default: [] },
    location: { type: String, default: 'unknown', trim: true },
    workMode: {
      type: String,
      enum: ['Remote', 'Hybrid', 'Onsite', 'unknown'],
      default: 'unknown'
    },
    stipendOrSalary: { type: String, default: 'unknown' },
    experienceRequirement: { type: String, default: 'unknown' },
    graduationEligibility: { type: String, default: 'unknown' },
    postedAt: { type: Date, default: null },
    applicationDeadline: { type: Date, default: null },
    applyUrl: { type: String, required: true, trim: true },
    hiringContactSource: { type: String, default: '' },
    publishedEmail: { type: String, default: '', trim: true, lowercase: true },
    recruiterName: { type: String, default: 'unknown', trim: true },
    sourceUrl: { type: String, default: 'unknown', trim: true },
    sourceProvider: {
      type: String,
      enum: [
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
        'career_page',
        'gemini_grounding',
        'manual'
      ],
      required: true,
      index: true
    },
    providerJobId: { type: String, default: '', trim: true },
    dedupeHash: { type: String, required: true, unique: true, index: true },
    discoveredAt: { type: Date, default: Date.now, index: true },

    // AI Matching fields
    matchScore: { type: Number, min: 0, max: 100, default: null, index: true },
    matchingSkills: { type: [String], default: [] },
    missingSkills: { type: [String], default: [] },
    graduationEligibilityStatus: { type: String, default: 'unknown' },
    experienceEligibilityStatus: { type: String, default: 'unknown' },
    reasonsToApply: { type: [String], default: [] },
    potentialConcerns: { type: [String], default: [] },
    recommendedProjects: { type: [String], default: [] },
    recommendedResumeCategory: { type: String, default: 'General Résumé' },
    applicationPriority: {
      type: String,
      enum: ['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    analyzedAt: { type: Date, default: null },

    status: {
      type: String,
      enum: [
        'NEW',
        'ANALYZED',
        'DRAFT_CREATED',
        'MANUAL_APPLICATION_REQUIRED',
        'APPLIED',
        'EXPIRED',
        'ARCHIVED'
      ],
      default: 'NEW',
      index: true
    }
  },
  { timestamps: true }
);

jobSchema.index({ sourceProvider: 1, providerJobId: 1 }, { sparse: true });
jobSchema.index({ applyUrl: 1 });
jobSchema.index({ companyName: 1, title: 1 });
jobSchema.index({ discoveredAt: -1, matchScore: -1 });

export const Job = mongoose.models.Job || mongoose.model('Job', jobSchema);
