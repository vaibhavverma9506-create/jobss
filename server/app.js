import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { verifyCsrf } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/authRoutes.js';
import cronRoutes from './routes/cronRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import emailRoutes from './routes/emailRoutes.js';
import gmailRoutes from './routes/gmailRoutes.js';
import jobRoutes from './routes/jobRoutes.js';
import replyRoutes from './routes/replyRoutes.js';
import resumeRoutes from './routes/resumeRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import trackerRoutes from './routes/trackerRoutes.js';
import { ensureBootstrapData } from './services/seedService.js';

export function createApp({ services = {}, skipDbMiddleware = false } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.locals.services = services;

  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );

  const allowedOrigins = new Set(
    [
      env.frontendUrl,
      env.backendUrl,
      'http://localhost:5173',
      'http://localhost:3000'
    ].filter(Boolean)
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use('/api', apiRateLimiter);
  app.use('/api', verifyCsrf);

  // Serverless-safe lazy DB connection & bootstrap
  if (!skipDbMiddleware) {
    let bootstrapped = false;
    app.use('/api', async (req, _res, next) => {
      try {
        if (req.path === '/health') return next();
        await connectDB();
        if (!bootstrapped) {
          await ensureBootstrapData();
          bootstrapped = true;
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/emails', emailRoutes);
  app.use('/api/gmail', gmailRoutes);
  app.use('/api/replies', replyRoutes);
  app.use('/api/resumes', resumeRoutes);
  app.use('/api', trackerRoutes);
  app.use('/api', settingsRoutes);
  app.use('/api', cronRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
