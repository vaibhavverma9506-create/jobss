# CareerPilot AI — Personal Job Search & Email Application Agent

A private, production-ready, Vercel-compatible full-stack AI agent built for **Vaibhav Verma** (B.Tech CSE, GLA University Mathura, Expected Graduation June 2027). It automatically discovers relevant internships and entry-level software engineering roles every 30 minutes via external scheduling, evaluates job fit using the Google Gemini API (`@google/genai`), drafts personalized emails saved as `PENDING_APPROVAL` in MongoDB Atlas, and **never sends any email without explicit manual approval** in the dashboard.

---

## Key Features

- **Automated 30-Minute Job Discovery (Serverless-Safe):** `POST /api/cron/search` triggered by Cron-job.org with DB-backed distributed locking (`ExecutionLock`), bounded batches, and persistent checkpoints.
- **Multi-Source Provider Adapters:** Jooble API, Adzuna API, Himalayas API, Remotive API, Arbeitnow API, public company career JSON/RSS feeds, and Gemini Google Search grounding (no CAPTCHA/anti-bot bypassing).
- **AI Job Matching & Email Generation (`@google/genai`):** Scores jobs 0–100 against Vaibhav's profile, prioritizes June 2027 internships, protects against prompt injection by isolating untrusted job text, and writes 100–180 word personalized emails. Never guesses recruiter emails; postings without a verified email are saved as `MANUAL_APPLICATION_REQUIRED`.
- **Mandatory Manual Approval Workflow:** Preview, inline edit (resets prior approval), attach/preview PDF résumés, AI regenerate, copy, reject, delete, single approve, and bulk approve with confirmation modal. Atomic claim (`SENDING`) prevents double sends, and uncertain provider responses enter `DELIVERY_UNKNOWN` requiring Gmail Sent reconciliation before retry.
- **Gmail REST API (OAuth 2.0) + Optional SMTP Adapter:** AES-256-GCM encrypted OAuth tokens on backend, PDF attachments over HTTPS, HR reply & bounce syncing, AI reply classification, Interview & Assignment tracker, and suggested reply drafts queued in `PENDING_APPROVAL`.
- **Persistent Vercel-Compatible Résumé Storage:** Uses Vercel Blob (`BLOB_READ_WRITE_TOKEN` / `PRIVATE_STORAGE_TOKEN`) with automatic MongoDB persistent binary storage fallback—never relies on ephemeral local disk.
- **Modern Dark/Light SaaS Dashboard:** React + Vite + Tailwind CSS + Recharts + Lucide React, displaying all metrics and logs in `Asia/Kolkata` (IST).

---

## Project Structure

```text
├── client/                     # React + Vite + Tailwind CSS frontend
│   ├── src/
│   │   ├── components/         # Layout, Modal, StatusBadge, Skeletons
│   │   ├── context/            # AuthContext, ThemeContext, ToastContext
│   │   ├── lib/api.js          # Fetch & PDF preview client (uses VITE_API_BASE_URL)
│   │   └── pages/              # Overview, Jobs, PendingApproval, Sent, Replies, Interviews, Resumes, Settings, Login
│   ├── .env                    # Client environment variables
│   ├── .env.example
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.js
├── server/                     # Express.js backend & Vercel serverless entry
│   ├── config/                 # env.js (loads server/.env), db.js
│   ├── middleware/             # JWT auth, CSRF check, cron secret, rate limit, error handler
│   ├── models/                 # All 14 Mongoose schemas
│   ├── routes/                 # Modular Express routers
│   ├── services/               # geminiService, gmailService, jobSearchService, emailWorkflowService, cronSearchService, resumeStorageService, providers/
│   ├── tests/                  # Automated test suite (node:test + supertest)
│   ├── utils/                  # AES-256-GCM crypto, HTML/prompt sanitization, IST timezone, logger
│   ├── .env                    # Server environment variables
│   ├── .env.example
│   ├── API.md                  # Full REST API specification
│   ├── app.js
│   ├── index.js                # Local server + Vercel default export
│   ├── package.json
│   └── vercel.json
├── .gitignore
├── package.json                # Root script delegation (no root node_modules)
├── README.md
└── vercel.json                 # Monorepo Vercel config (server/index.js + client/dist)
```

---

## Local Installation & Development

1. **Install dependencies:**
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```

2. **Configure separate environment files:**
   - Server: copy `server/.env.example` to `server/.env` and set `MONGO_URI`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `GEMINI_API_KEY`, and Google OAuth credentials.
   - Client: copy `client/.env.example` to `client/.env` (`VITE_API_BASE_URL=/api` locally, or your deployed backend URL if hosted separately).

3. **Set up Single-Admin Google Authenticator Login:**
   *(Run once to generate your TOTP QR code and 8 offline recovery codes. Use `-- --reset` to rotate.)*
   ```bash
   npm run setup-admin
   ```

4. **Start backend & frontend (in two terminals):**
   ```bash
   npm run dev:server
   npm run dev:client
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3000/api/health`

5. **Run automated tests:**
   ```bash
   npm test
   ```
   All tests run offline using mocked providers and an in-memory Mongoose test store. No real emails are sent during tests.

---

## External Service Setup & Real Quota Limitations

### 1. MongoDB Atlas (Free M0 Tier)
- Create a free M0 cluster at MongoDB Atlas (512 MB storage, shared RAM).
- Add Network Access IP allowlist (`0.0.0.0/0` for Vercel dynamic serverless IPs) with a strong database username/password.
- Copy the SRV connection string to `MONGO_URI`.

### 2. Google Gemini API (`@google/genai`)
- Create an API key in Google AI Studio and set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite`.
- **Quota Note:** Google AI Studio free tier enforces per-minute (RPM), tokens-per-minute (TPM), and daily (RPD) limits that vary by model and Google account region, and Google Search grounding (`googleSearch`) has separate daily quota/billing rules depending on your tier. CareerPilot AI logs every call in `APIUsage`, handles HTTP 429 quota errors gracefully, and lets you configure `MAX_DAILY_DRAFTS` and toggle `geminiGrounding` in Settings.

### 3. Google Gmail OAuth 2.0
1. Open Google Cloud Console -> Create a project -> Enable **Gmail API**.
2. Configure **OAuth Consent Screen** (External, add your own Gmail address as a **Test User** while in Testing mode, or publish if using your own domain).
3. Request scopes:
   - `https://www.googleapis.com/auth/gmail.send`
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/userinfo.email`
4. Create **OAuth 2.0 Client ID** (Web application):
   - Authorized redirect URIs:
     - Local: `http://localhost:3000/api/gmail/callback`
     - Production (Vercel): `https://your-vercel-domain.vercel.app/api/gmail/callback`
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in environment variables.
6. Note: Free Gmail accounts have daily sending limits (typically ~500 emails/day for standard Gmail, lower for new accounts). Keep `MAX_DAILY_EMAILS=20` or similar conservative value.

### 4. Private Résumé Storage on Vercel
- **Option A (Cloudinary — Free Tier, Private):** Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`). PDFs are uploaded as `resource_type: 'raw'`, `type: 'private'` and downloaded using short-lived signed URLs (`private_download_url`).
- **Option B (Vercel Blob):** Create a Vercel Blob store in your Vercel project dashboard and copy `BLOB_READ_WRITE_TOKEN` (or `PRIVATE_STORAGE_TOKEN`).
- **Option C (Zero extra setup):** Leave Cloudinary and Blob tokens blank; CareerPilot AI automatically stores PDFs (up to 5 MB) inside MongoDB (`Resume.fileBuffer`) so uploads persist across serverless cold starts.

### 5. Cron-job.org (30-Minute Online Scheduler)
1. Create a free account on [cron-job.org](https://cron-job.org).
2. Create a new cron job:
   - **URL:** `https://your-vercel-domain.vercel.app/api/cron/search`
   - **Method:** `POST`
   - **Schedule:** Every 30 minutes (`*/30 * * * *`)
   - **Headers:** `x-cron-secret: <YOUR_CRON_SECRET>`
   - **Timeout:** Set to 30+ seconds.
3. Cron-job.org runs in the cloud even when your laptop and phone are switched off.

### 6. Vercel Deployment
1. Push this repository to a **private** GitHub repository (never commit `.env`).
2. Import the repository into Vercel.
3. Vercel automatically reads `vercel.json` (`vercel-build` builds `client/dist`, and `/api/*` routes to `server/index.js`).
4. Add all environment variables from `server/.env.example` (and `client/.env.example` if deploying separately) in Vercel Project Settings -> Environment Variables (set `NODE_ENV=production`, `FRONTEND_URL`, `BACKEND_URL`, and `GOOGLE_REDIRECT_URI` to your `https://...vercel.app` URL).
5. Set `ADMIN_PASSWORD` temporarily in Vercel during first boot so `ensureBootstrapData` creates your admin login automatically, then remove `ADMIN_PASSWORD` from Vercel env vars afterwards.

---

## Security Guarantees

- **Mandatory Manual Approval:** `env.requireApproval` is hardcoded to `true` and `env.autoSend` is hardcoded to `false`. Cron routes (`cronRoutes.js` / `cronSearchService.js`) never import or invoke email sending functions.
- **Prompt Injection Defense:** External job descriptions and email replies are stripped of HTML/scripts and wrapped in `<UNTRUSTED_JOB_DATA>` / `<UNTRUSTED_EMAIL_REPLY>` delimiters with strict system instructions and Zod schema validation.
- **Encrypted OAuth Tokens:** Gmail access and refresh tokens are encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) and never exposed to the frontend.
- **Duplicate Prevention:** Enforced with unique MongoDB indexes (`Job.dedupeHash`, `Application.dedupeKey`, `EmailReply.gmailMessageId`) and atomic `findOneAndUpdate` claims before dispatch.
