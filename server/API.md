# CareerPilot AI — Backend API Documentation

All private routes require a valid JWT via `HttpOnly` cookie (`careerpilot_token`) or `Authorization: Bearer <token>` header.
State-changing cookie requests also enforce Origin/Referer CSRF verification.

## Authentication (Single-Admin Google Authenticator TOTP)
- `GET /api/auth/status` — Public check returning `{ configured, label, issuer, lockedUntil }`.
- `POST /api/auth/login` — Authenticate single-user admin with `{ code }` (6-digit Google Authenticator TOTP or offline one-time recovery code; no email/password required). Enforces anti-replay step checks and 5-attempt lockout. Sets `HttpOnly` cookie and returns `{ token, user, usedRecoveryCode, remainingRecoveryCodes }`.
- `POST /api/auth/logout` — Clears auth cookie.
- `GET /api/auth/me` — Returns current authenticated user profile (never returns OAuth tokens or TOTP secrets).

## Dashboard
- `GET /api/dashboard/stats` — Returns 13 overview metrics, 7-day discovery/send trend (`Asia/Kolkata`), provider breakdown, Gemini API usage, and recent activity logs.

## Jobs
- `GET /api/jobs` — Paginated job list supporting `search`, `location`, `workMode`, `source`, `status`, `minScore`, `sortBy`, `sortOrder`, `page`, `limit`.
- `POST /api/jobs/search` — Manually triggers one bounded search + AI matching + draft creation cycle. Never sends emails.
- `POST /api/jobs/gemini-search` — Searches live job boards + Gemini Google Search grounding (when quota permits) and ranks real jobs using Gemini AI (`{ query, location, maxJobs }`). Never invents jobs or sends emails.
- `GET /api/jobs/:id` — Returns full details of a single discovered job.
- `POST /api/jobs/:id/analyze` — Runs Gemini match analysis on a single job.
- `POST /api/jobs/:id/generate-email` — Analyzes (if needed) and creates a `PENDING_APPROVAL` draft (or `MANUAL_APPLICATION_REQUIRED` if no verified email exists on the posting).
- `POST /api/jobs/:id/mark-manual-applied` — Records a manual portal application in `Application` and marks the job `APPLIED`.

## Emails & Manual Approval Workflow
- `GET /api/emails/pending` — Lists drafts pending review (`?status=PENDING_APPROVAL` or `MANUAL_APPLICATION_REQUIRED`).
- `GET /api/emails/contacts-summary` — Returns remaining/drafted counts from `server/config/emails.json` and whether Nodemailer SMTP / Gmail OAuth is active.
- `POST /api/emails/generate-from-contacts` — Generates `PENDING_APPROVAL` drafts one-by-one via Gemini for companies in `server/config/emails.json` (`{ batchSize, roleTitle }`). Never auto-sends.
- `GET /api/emails/sent` — Paginated sent email history with provider message IDs, thread IDs, and IST timestamps.
- `GET /api/emails/failed` — Lists `FAILED`, `DELIVERY_UNKNOWN`, and `REJECTED` drafts.
- `PATCH /api/emails/:id` — Edit `recipientEmail`, `recipientName`, `subject`, `body`, or `resumeId`. Automatically resets approval so edited content must be explicitly approved.
- `DELETE /api/emails/:id` — Deletes an unsent draft.
- `POST /api/emails/:id/approve` — Validates recipient, content, attachment, daily cap, and duplicates; atomically claims draft (`SENDING`); dispatches via Gmail REST API (or SMTP if `{ useSmtp: true }`); records `Application` and `providerMessageId`.
- `POST /api/emails/bulk-approve` — Requires `{ draftIds: string[], confirmed: true }`. Processes each draft atomically and returns per-draft results.
- `POST /api/emails/:id/reject` — Marks draft `REJECTED` (cannot be sent afterwards).
- `POST /api/emails/:id/regenerate` — Regenerates subject and body with Gemini and resets status to `PENDING_APPROVAL`.
- `POST /api/emails/:id/reconcile` — Checks Gmail Sent folder for a `DELIVERY_UNKNOWN` draft and resolves it to `SENT` or `FAILED` before allowing retry.

## Gmail OAuth 2.0
- `GET /api/gmail/status` — Returns `{ gmailConnected, gmailEmail, oauthConfigured, smtpConfigured }`.
- `GET /api/gmail/connect` — Returns Google OAuth 2.0 consent URL with signed state token.
- `GET /api/gmail/callback` — Exchanges OAuth code, encrypts tokens with AES-256-GCM, stores on `User`, redirects to dashboard Settings.
- `POST /api/gmail/disconnect` — Revokes token and clears stored OAuth credentials.

## HR Replies & Tracker
- `GET /api/replies` — Lists synced HR replies (`?category=...`).
- `POST /api/replies/sync` — Fetches recent replies/bounces from Gmail, classifies via Gemini, creates `Interview` / `Assignment` items when detected, and queues suggested reply drafts in `PENDING_APPROVAL`.
- `GET /api/interviews` — Returns tracked interviews and assignments.
- `POST /api/interviews` / `PATCH /api/interviews/:id` / `DELETE /api/interviews/:id` — Manage interview entries.
- `POST /api/assignments` / `PATCH /api/assignments/:id` / `DELETE /api/assignments/:id` — Manage assignment entries.

## Résumé Manager
- `GET /api/resumes` — Lists stored PDF résumé metadata.
- `POST /api/resumes/upload` — Multipart upload (`file` PDF <= 5MB, `name`, `category`, `extractedSummary`, `isDefault`, optional `replaceResumeId`). Stored in Vercel Blob or MongoDB binary storage.
- `GET /api/resumes/:id/download` — Streams stored PDF (`?inline=true` for browser preview).
- `PATCH /api/resumes/:id/default` — Sets default résumé.
- `DELETE /api/resumes/:id` — Deletes résumé from storage and DB.

## Settings, Agent Control & Cron
- `GET /api/settings` — Returns `AgentSettings` (with enforced `requireApproval: true`, `autoSend: false`) and `Profile`.
- `PATCH /api/settings` — Updates roles, locations, match threshold, daily caps, Gemini model, providers, and signature.
- `PATCH /api/profile` — Updates candidate availability, skills, URLs, and résumé highlights.
- `POST /api/agent/start` / `POST /api/agent/pause` — Enables or pauses scheduled searches.
- `POST /api/cron/search` — External scheduler endpoint authenticated with `x-cron-secret` (or `Authorization: Bearer <CRON_SECRET>`). Acquires DB execution lock, runs bounded search/match/draft cycle, releases lock. **Never sends emails.**
- `GET /api/cron/logs` — Lists recent `CronExecution` runs.
- `GET /api/health` — Public health check returning DB status and safety flags.
