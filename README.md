# AI Recruitment Application

This repository is being refactored into a secure, independently deployed recruitment platform for Malaysian SMEs. The current codebase still contains legacy Next.js routes and separate PDF/image processing pipelines; do not extend those pipelines while the replacement is being designed and validated.

## Security notice

Credentials previously published in this repository must be treated as compromised. Do not copy, test, or reuse any historical Supabase, Gmail, Roboflow, or related value.

Before connecting this project to any environment, the authorized credential owners must revoke and rotate the exposed credentials and update the relevant secret stores out of band. Repository history cleanup and rotation evidence are tracked in Linear issue `VIN-6`; replacing values in the current README does not complete that work.

Never commit a populated environment file. Values prefixed with `NEXT_PUBLIC_` are intentionally included in the browser bundle and must not contain secrets. The Supabase service-role key, Gmail app password, and other secrets are server-only and must never receive a `NEXT_PUBLIC_` prefix or be imported into a Client Component.

## Prerequisites

- Node.js 22.x or later
- npm 10.x or later
- Python 3.10 or later
- Tesseract OCR for the legacy image pipeline only

The legacy Python dependency set is large and is scheduled for replacement by the project delivery plan.

## Local setup

### 1. Install dependencies

```powershell
npm ci
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

On macOS or Linux, activate the virtual environment with `source .venv/bin/activate`.

### 2. Create local environment configuration

Copy the tracked placeholder template. Never populate `.env.example` itself.

```powershell
Copy-Item .env.example .env.local
```

On macOS or Linux:

```bash
cp .env.example .env.local
```

Replace every placeholder in `.env.local` with an approved, newly rotated value from the appropriate credential owner. Unchanged placeholders intentionally stop Next.js during build or startup, and configuration errors name invalid variables without printing their values.

The Next.js runtime contract is:

| Variable | Visibility | Required behavior |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Browser-visible | Canonical frontend origin used for redirects and email links |
| `NEXT_PUBLIC_API_URL` | Browser-visible | FastAPI origin used by rewrites, health checks, and API callers |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser-visible | Supabase project origin |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-visible | Rotated low-privilege browser key; authorization still depends on correct RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret | Rotated privileged key used only by trusted server code |
| `GMAIL_USERNAME` | Server-only | Approved SMTP sender address |
| `GMAIL_APP_PASSWORD` | Server-only secret | Rotated SMTP app password |

All seven values are required for `next dev`, `next build`, and `next start`. The site and API origins must be distinct and contain no path, credentials, query, or fragment. Production requires HTTPS and rejects loopback hosts; development may use HTTP only for reserved loopback hosts. `NODE_ENV` is managed by Next.js and must not be added to `.env.local`.

`NEXT_PUBLIC_*` values are frozen into browser bundles during `next build`, so each independently deployed SME instance must be built with its own approved public configuration. Server-only values remain outside browser exports and bundles.

Before enabling public email registration in any managed Supabase environment, require email confirmation and set the Supabase Site URL to the same canonical origin as `NEXT_PUBLIC_SITE_URL`. Allow only that origin's exact `/api/auth/callback`, `/auth/onboarding`, and `/auth/reset-password` destinations. Copy and verify the committed confirmation and recovery email templates in the Supabase dashboard, and verify that the hosted mail plan, SMTP ownership, and email-send rate limits support them. This token-hash flow depends on custom templates; [new Free projects using Supabase's default SMTP cannot customize them](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), so those projects require custom SMTP or a qualifying paid plan before email auth is enabled. The committed local Supabase configuration requires confirmation and enforces a 60-second resend interval; dashboard-managed staging and production settings must be checked separately before release. Public registration, verification-resend, and password-reset responses are intentionally generic so they do not disclose whether an address already has an account.

The template also lists `TESSERACT_PATH`, `ROBOFLOW_API_URL`, `ROBOFLOW_API_KEY`, `ROBOFLOW_MODEL_ID`, and `HF_MODEL_ID` for the legacy resume-processing pipeline. That pipeline is scheduled for replacement; use only approved synthetic or anonymized data while it exists.

### 3. Run the services

After setting the development origins in `.env.local`, start Next.js:

```powershell
npm run dev
```

In a separate terminal, activate `.venv` and start FastAPI without reinstalling dependencies:

```powershell
.venv\Scripts\Activate.ps1
python -m uvicorn api.index:app --reload
```

The example development origins are <http://localhost:3000> for the frontend and <http://127.0.0.1:8000> for FastAPI. They are explicit development configuration, not production fallbacks.

## Available verification commands

```powershell
npm run lint
npm run typecheck
npm test
npm run build
python -m unittest discover -s tests/vin7 -p "test_*.py"
```

The broader security, backend, database, accessibility, AI-quality, and release gates required for production are tracked in the project delivery plan. Their absence from the current repository must not be interpreted as a passing result.

## Current structure

```text
api/             Legacy FastAPI API and resume-processing code
src/             Next.js application
supabase/        Legacy schema/configuration pending migration redesign
public/          Static frontend assets
```

The deployed FastAPI entrypoint currently registers only the root and health application endpoints; FastAPI's schema and documentation endpoints remain public and describe only those two paths. Legacy resume-processing and ranking modules remain in the tree for replacement work, but they are intentionally not registered until authenticated `/api/v1` contracts satisfy the Phase 0 security gates.

Delivery work is tracked in the Linear team `VIN`, project `AI Recruitment App`.
