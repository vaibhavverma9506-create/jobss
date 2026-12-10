import express from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import {
  disconnectGmail,
  generateGmailAuthUrl,
  handleGmailOAuthCallback
} from '../services/gmailService.js';
import { logActivity } from '../utils/logger.js';

const router = express.Router();

router.get('/status', requireAuth, (req, res) => {
  return res.json({
    gmailConnected: Boolean(req.user.gmailConnected),
    gmailEmail: req.user.gmailEmail || '',
    oauthConfigured: Boolean(env.googleClientId && env.googleClientSecret),
    smtpConfigured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass)
  });
});

router.get('/connect', requireAuth, (req, res, next) => {
  try {
    const state = jwt.sign({ uid: String(req.user._id), purpose: 'gmail_oauth' }, env.jwtSecret, {
      expiresIn: '10m'
    });
    const url = generateGmailAuthUrl(state);
    return res.json({ url });
  } catch (err) {
    next(err);
  }
});

router.get('/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    if (error) {
      return res.redirect(`${env.frontendUrl}/settings?gmail=error&reason=${encodeURIComponent(String(error))}`);
    }
    if (!code || !state) {
      return res.redirect(`${env.frontendUrl}/settings?gmail=error&reason=missing_params`);
    }

    const decoded = jwt.verify(String(state), env.jwtSecret);
    if (decoded.purpose !== 'gmail_oauth' || !decoded.uid) {
      return res.redirect(`${env.frontendUrl}/settings?gmail=error&reason=invalid_state`);
    }

    const result = await handleGmailOAuthCallback({
      code: String(code),
      userId: decoded.uid
    });

    await logActivity({
      level: 'info',
      category: 'gmail',
      action: 'gmail_connected',
      message: `Connected Gmail account ${result.gmailEmail}`
    });

    return res.redirect(`${env.frontendUrl}/settings?gmail=connected`);
  } catch (err) {
    return res.redirect(
      `${env.frontendUrl}/settings?gmail=error&reason=${encodeURIComponent(err.message || 'oauth_failed')}`
    );
  }
});

router.post('/disconnect', requireAuth, async (req, res, next) => {
  try {
    const result = await disconnectGmail(req.user._id);
    await logActivity({
      level: 'info',
      category: 'gmail',
      action: 'gmail_disconnected',
      message: 'Disconnected Gmail account'
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
