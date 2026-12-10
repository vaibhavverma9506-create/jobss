import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    url: { type: String, required: true },
    summary: { type: String, default: '' },
    techStack: [{ type: String }]
  },
  { _id: false }
);

const profileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    name: { type: String, required: true, default: 'Vaibhav Verma' },
    education: {
      type: String,
      default: 'B.Tech Computer Science and Engineering'
    },
    university: {
      type: String,
      default: 'GLA University, Mathura'
    },
    expectedGraduation: {
      type: String,
      default: 'June 2027'
    },
    availability: {
      type: String,
      default: 'Immediate for suitable internships'
    },
    skills: {
      type: [String],
      default: [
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
      ]
    },
    portfolioUrl: {
      type: String,
      default: 'https://vaibhav-verma-portfolio.netlify.app/'
    },
    githubUrl: {
      type: String,
      default: 'https://github.com/vaibhavverma389'
    },
    projects: {
      type: [projectSchema],
      default: [
        {
          name: 'Digital Mandi',
          url: 'https://digital-mandi-vaibhav.vercel.app/',
          summary: 'Full-stack agricultural marketplace web application.',
          techStack: ['React.js', 'Node.js', 'Express.js', 'MongoDB']
        },
        {
          name: 'Smart Bus Booking System',
          url: 'https://bus-bookings-project.vercel.app/',
          summary: 'Full-stack bus ticket reservation and route management platform.',
          techStack: ['React.js', 'Node.js', 'Express.js', 'MongoDB']
        },
        {
          name: 'Studifyo',
          url: 'https://studifyo.vercel.app/',
          summary: 'Student productivity and learning web platform.',
          techStack: ['Next.js', 'React.js', 'Node.js']
        }
      ]
    },
    resumeHighlights: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

export const Profile = mongoose.models.Profile || mongoose.model('Profile', profileSchema);
