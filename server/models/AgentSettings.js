import mongoose from 'mongoose';

const agentSettingsSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: 'default', unique: true },
    agentEnabled: { type: Boolean, default: true },
    searchIntervalMinutes: { type: Number, default: 30, min: 15, max: 1440 },
    preferredRoles: {
      type: [String],
      default: [
        'Software Engineer Intern',
        'SDE Intern',
        'Full Stack Developer Intern',
        'MERN Stack Developer Intern',
        'React Developer Intern',
        'Node.js Developer Intern',
        'Backend Developer Intern',
        'Frontend Developer Intern',
        'GenAI Developer Intern',
        'Software Developer Fresher',
        'Entry-level Software Engineer'
      ]
    },
    preferredLocations: {
      type: [String],
      default: [
        'Remote India',
        'Noida',
        'Gurugram',
        'Delhi NCR',
        'Bengaluru',
        'Hyderabad',
        'Pune',
        'Lucknow',
        'Indore'
      ]
    },
    maxDailyDrafts: { type: Number, default: 50, min: 1, max: 200 },
    maxDailyEmails: { type: Number, default: 20, min: 1, max: 100 },
    minMatchScore: { type: Number, default: 75, min: 0, max: 100 },
    jobMaxAgeDays: { type: Number, default: 7, min: 1, max: 30 },
    geminiModel: { type: String, default: 'gemini-3.5-flash-lite' },
    defaultResumeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Resume',
      default: null
    },
    emailSignature: {
      type: String,
      default:
        'Best regards,\nVaibhav Verma\nB.Tech CSE (Expected June 2027), GLA University, Mathura\nPortfolio: https://vaibhav-verma-portfolio.netlify.app/\nGitHub: https://github.com/vaibhavverma389'
    },
    followUpIntervalDays: { type: Number, default: 5, min: 1, max: 30 },
    enabledProviders: {
      jooble: { type: Boolean, default: true },
      adzuna: { type: Boolean, default: true },
      himalayas: { type: Boolean, default: true },
      remotive: { type: Boolean, default: true },
      arbeitnow: { type: Boolean, default: true },
      jobicy: { type: Boolean, default: true },
      remoteok: { type: Boolean, default: true },
      indiaBoards: { type: Boolean, default: true },
      hnHiring: { type: Boolean, default: true },
      serperSearch: { type: Boolean, default: true },
      careerPages: { type: Boolean, default: false },
      geminiGrounding: { type: Boolean, default: true }
    },
    indiaOnly: { type: Boolean, default: true },
    autoSendEnabled: { type: Boolean, default: null },
    careerPageUrls: {
      type: [String],
      default: []
    },
    timezone: { type: String, default: 'Asia/Kolkata' },
    lastSearchAt: { type: Date, default: null },
    nextScheduledSearchAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const AgentSettings =
  mongoose.models.AgentSettings || mongoose.model('AgentSettings', agentSettingsSchema);
