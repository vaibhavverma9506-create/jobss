import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AgentSettings, Profile, User } from '../models/index.js';

/**
 * Ensures singleton AgentSettings, Vaibhav Verma's Profile, and initial admin User exist.
 */
export async function ensureBootstrapData() {
  let settings = await AgentSettings.findOne({ singletonKey: 'default' });
  if (!settings) {
    settings = await AgentSettings.create({
      singletonKey: 'default',
      searchIntervalMinutes: env.jobSearchInterval,
      maxDailyEmails: env.maxDailyEmails,
      maxDailyDrafts: env.maxDailyDrafts,
      minMatchScore: env.minMatchScore,
      jobMaxAgeDays: env.jobMaxAgeDays,
      geminiModel: env.geminiModel,
      timezone: env.timezone
    });
  }

  let user = await User.findOne({ email: env.adminEmail });
  if (!user && env.adminPassword) {
    const passwordHash = await bcrypt.hash(env.adminPassword, 12);
    user = await User.create({
      email: env.adminEmail,
      passwordHash,
      name: 'Vaibhav Verma',
      role: 'admin'
    });
  }

  let profile = await Profile.findOne({});
  if (!profile) {
    profile = await Profile.create({
      userId: user?._id || null,
      name: 'Vaibhav Verma',
      education: 'B.Tech Computer Science and Engineering',
      university: 'GLA University, Mathura',
      expectedGraduation: 'June 2027',
      availability: 'Immediate for suitable internships',
      skills: [
        'Java',
        'DSA',
        'JavaScript',
        'React.js',
        'Next.js',
        'Node.js',
        'Express.js',
        'MongoDB',
        'REST APIs',
        'Git',
        'GitHub',
        'Python'
      ],
      portfolioUrl: 'https://vaibhav-verma-portfolio.netlify.app/',
      githubUrl: 'https://github.com/vaibhavverma389',
      projects: [
        {
          name: 'Digital Mandi',
          url: 'https://digital-mandi-vaibhav.vercel.app/',
          summary: 'Full-stack agricultural marketplace platform built with MERN stack.',
          techStack: ['React.js', 'Node.js', 'Express.js', 'MongoDB']
        },
        {
          name: 'Smart Bus Booking System',
          url: 'https://bus-bookings-project.vercel.app/',
          summary: 'Full-stack bus ticket booking and route management application.',
          techStack: ['React.js', 'Node.js', 'Express.js', 'MongoDB']
        },
        {
          name: 'Studifyo',
          url: 'https://studifyo.vercel.app/',
          summary: 'Student learning and productivity web application.',
          techStack: ['Next.js', 'React.js', 'Node.js']
        }
      ]
    });
  }

  return { user, profile, settings };
}
