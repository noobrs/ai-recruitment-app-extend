# AI Recruitment Application

This repository is being refactored into a secure, independently deployed recruitment platform for Malaysian SMEs. [`GOAL.md`](GOAL.md) defines the intended product, architecture, delivery phases, and definition of done. The current codebase still contains legacy Next.js routes and separate PDF/image processing pipelines; do not extend those pipelines while the replacement is being designed and validated.

## Security notice

Credentials previously published in this repository must be treated as compromised. Do not copy, test, or reuse any historical Supabase, Gmail, Roboflow, or related value.

Before connecting this project to any environment, the authorized credential owners must revoke and rotate the exposed credentials and update the relevant secret stores out of band. Repository history cleanup and rotation evidence are tracked in Linear issue `VIN-6`; replacing values in the current README does not complete that work.

Never commit a populated environment file. Values prefixed with `NEXT_PUBLIC_` are intentionally included in the browser bundle and must not contain secrets. In particular, `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be renamed with a `NEXT_PUBLIC_` prefix or imported into a client component.

## Prerequisites

- Node.js 22.x or later
- npm 10.x or later
- Python 3.10 or later
- Tesseract OCR for the legacy image pipeline only

The legacy Python dependency set is large and is scheduled for replacement under `GOAL.md`.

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

Replace each placeholder in `.env.local` with an approved value from the appropriate credential owner. Do not reuse values from Git history. The current FastAPI bootstrap reads the root `.env.local`; Next.js also loads it during local development.

Environment categories:

- Browser-visible configuration: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, and `NEXT_PUBLIC_API_URL`.
- Server-only secrets: `SUPABASE_SERVICE_ROLE_KEY`, `GMAIL_USERNAME`, and `GMAIL_APP_PASSWORD`.
- Legacy resume-pipeline configuration: `TESSERACT_PATH`, `ROBOFLOW_API_URL`, `ROBOFLOW_API_KEY`, `ROBOFLOW_MODEL_ID`, and `HF_MODEL_ID`.

### 3. Run the services

Start Next.js:

```powershell
npm run dev
```

In a separate terminal, activate `.venv` and start FastAPI without reinstalling dependencies:

```powershell
.venv\Scripts\Activate.ps1
python -m uvicorn api.index:app --reload
```

The frontend defaults to <http://localhost:3000> and the backend to <http://127.0.0.1:8000>.

## Available verification commands

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

The broader security, backend, database, accessibility, AI-quality, and release gates required for production are listed in `GOAL.md`. Their absence from the current repository must not be interpreted as a passing result.

## Current structure

```text
api/             Legacy FastAPI API and resume-processing code
src/             Next.js application
supabase/        Legacy schema/configuration pending migration redesign
public/          Static frontend assets
```

Delivery work is tracked in the Linear team `VIN`, project `AI Recruitment App`, using milestone and branch rules defined in `GOAL.md` and `AGENTS.md`.
