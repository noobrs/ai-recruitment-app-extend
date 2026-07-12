# AGENTS.md

## Mission and source of truth

This repository is being refactored into a secure, maintainable, independently deployed recruitment platform for Malaysian SMEs. Read `GOAL.md` before planning or changing the project. It defines the product scope, architecture, delivery phases, quality gates, and definition of done; this file translates those requirements into day-to-day agent rules.

When repository code or `README.md` conflicts with `GOAL.md`, treat the code and README as legacy state to migrate, not the intended architecture. Keep changes aligned with the relevant Linear issue and its acceptance criteria.

## Non-negotiable product rules

- Build one versioned codebase that can be deployed as a separate managed instance for each SME. Do not introduce customer-specific forks or bespoke branches.
- Keep final hiring decisions human-controlled. AI may draft, extract, explain, and suggest, but must never automatically reject, shortlist, progress, or contact a candidate.
- Do not infer or use protected characteristics in hiring recommendations. Match assessments must cite approved job criteria and resume evidence and support human correction, override, and regeneration.
- Do not implement feature UI until its responsive Figma design is approved. Match approved states, tokens, accessibility behavior, and responsive layouts.
- Treat security, privacy, accessibility, observability, testing, and deployability as acceptance criteria, not later cleanup.
- Version 1 is responsive web only. Do not add native apps, multi-tenant SaaS infrastructure, a platform-admin control plane, recruiter chat, payroll, onboarding, advanced analytics, or other out-of-scope features.
- Optimize for a simple complete hiring workflow and the pilot goal of reducing time-to-useful-shortlist by at least 50%; avoid technical novelty that does not serve this outcome.

## Delivery order and workflow

Security remediation is Phase 0 and blocks feature development. Do not build new features on top of known exposed credentials, unsafe authorization, or undocumented privileged access.

Before implementation:

1. Locate or create a Linear issue in team `Vin Sen` (`VIN`) and project `AI Recruitment App`, with explicit acceptance criteria.
2. Confirm the work belongs to the current milestone and that prerequisite security, design, provider, or deployment decisions are complete.
3. Move the issue to the active state.
4. Work on a focused branch named `feat/VIN-123-short-description`, `fix/VIN-123-short-description`, or `chore/VIN-123-short-description`.

Include the `VIN-123` identifier in commits and the pull-request title. Link the PR and issue, update Linear when work is blocked, opened, merged, or deployed, and keep PRs small and reversible. Never push directly to `main`, bypass a required check, or merge without human review. Use squash merge.

Record consequential architectural choices as ADRs, especially GenAI provider/fallback behavior and the managed deployment platform. Do not silently encode such decisions only in implementation.

## Architecture boundaries

### Frontend (`src/`)

- Use Next.js, React, and strict TypeScript for presentation, browser state, accessibility, and calls to documented backend APIs.
- Do not add core business rules, privileged database operations, service-role credentials, or AI orchestration to Next.js routes or server actions.
- Prefer server-rendered initial data where appropriate. Put pagination, search, and filters in the URL for scalable list views.
- Generate or validate frontend API types from the FastAPI OpenAPI contract; do not maintain drifting hand-written duplicates.
- Meet WCAG 2.2 AA: semantic controls, keyboard operation, visible focus, accessible names, sufficient contrast, and screen-reader-friendly asynchronous status.
- Implement loading, empty, validation, error, retry, success, disabled, and permission-denied states defined in the approved design.

### Backend (`api/`)

- Evolve the backend into a Python/FastAPI modular monolith. Business logic, authorization, database access, file handling, and AI orchestration belong here.
- Expose authenticated, versioned endpoints under `/api/v1`.
- Validate Supabase JWTs and permissions on every protected operation. Never trust a client-supplied user ID, organization ID, or role.
- Return structured, stable errors without stack traces, secrets, raw provider payloads, or personal data.
- Run resume processing and other long operations through an idempotent, retryable, observable background-job mechanism that is safe to resume.
- Keep GenAI access behind provider adapters. Validate structured output against a versioned schema and retain provider/model/prompt/schema versions, usage, cost estimate, latency, confidence, warnings, and errors.

### Database and storage (`supabase/`)

- Treat the legacy `supabase/schema.sql` and development data as replaceable. New database work must use ordered, repeatable migrations plus deterministic development seed data.
- Use UUID primary keys unless an external constraint requires otherwise. Add explicit foreign keys, lifecycle timestamps, status constraints, and indexes for authorization and common queries.
- Use relational columns for stable entities and JSONB only for versioned AI payloads where normalization adds no useful constraint.
- Enable and test RLS on every exposed table. Update policies need both row-selection and post-update checks. Restrict grants and test explicit denial across job seeker, recruiter, and admin roles.
- Store private, stable object paths for resumes and profile assets, never long-lived or expiring signed URLs in database records.
- Preserve processing and recommendation history; do not overwrite AI results in place.
- Keep organization ownership in the schema even though each initial deployment serves one SME.
- Store salary as nullable numeric minimum/maximum values in MYR and prevent more than one active application per candidate and job.

## Unified resume and AI processing

The current `api/image/` and `api/pdf/` trees, OCR/layout/classification stack, `/api/py/process-image`, `/api/py/process-pdf`, and heavyweight local ML dependencies are legacy. Do not extend these pipelines. Replace them only after the unified pipeline satisfies its acceptance tests, then remove the superseded code and dependencies.

The replacement ingestion flow must:

- accept only explicitly supported PDF, JPG, and PNG files;
- verify signature, MIME type, size, and page count;
- store the original in private storage under a stable object key;
- create an asynchronous processing record with queryable status;
- extract data through the selected GenAI provider adapter;
- validate it with a versioned schema; and
- require the candidate to review and approve or correct extracted information.

Use only consented, anonymized, or synthetic data during provider evaluation until privacy and Malaysian PDPA handling are approved. Never put real applicant data in fixtures, snapshots, logs, prompts used for ad hoc debugging, or committed evaluation files.

## Security and privacy

- Assume every live-looking Supabase, Gmail, Roboflow, and related value in the current README or Git history is compromised. Never use, repeat, test, or move those values. Replace documentation with placeholders only after credential owners revoke and rotate them.
- Never expose a Supabase service-role or other secret through `NEXT_PUBLIC_*`, browser bundles, logs, errors, fixtures, screenshots, commits, or PR text.
- Keep environment files untracked, maintain a placeholder-only `.env.example`, validate required environment variables at startup, and enable secret scanning.
- Restrict CORS to approved origins. Apply authentication, least privilege, rate limits, upload limits, dependency scanning, safe logging, and personal-data redaction.
- Define and enforce consent, retention, export, withdrawal, and deletion behavior for resumes and applications.
- Audit sensitive authentication, administration, hiring-stage, data-access, and AI actions without storing unnecessary personal data.
- Admin access must come only from protected invitation or provisioning. It must never be selectable during public registration.
- Stop and escalate if a change might expose credentials or applicant data, weaken authorization/RLS, or use real personal data without approved governance.

## Testing and verification

Run the smallest relevant checks while iterating and all applicable gates before handoff. Do not claim a check passed unless it was run successfully. If the repository lacks a required command, state the gap and add the tooling in a scoped issue rather than silently treating the gate as passed.

Commands currently available:

```powershell
npm run lint
npx tsc --noEmit
npm run build
python -m uvicorn api.index:app --reload
```

`npm run fastapi-dev` installs dependencies every time and is intended only for local convenience; prefer activating `.venv` and invoking Uvicorn directly after setup. Do not add unpinned dependencies casually.

The target CI gates from `GOAL.md` include:

- frontend formatting/lint, strict type checking, unit/component/accessibility/visual tests, production build, and Playwright critical workflows;
- backend formatting/lint/type checks, unit tests, authenticated API contracts/integration tests, and job/file validation/idempotency/retry/timeout tests;
- clean database rebuild from migrations, seed and constraint checks, RLS/storage denial tests, dependency/static-security/secret scans;
- versioned Malaysian resume extraction and human-comparison evaluations, including malformed, multilingual, scanned, image-based, multi-column, and incomplete inputs; and
- staging acceptance for all three roles, backup/restore rehearsal, deployment smoke tests, health/log/alert/AI-usage verification, and rollback evidence.

Mock GenAI providers in routine CI. Run controlled live-provider evaluations separately, with approved data and cost controls. A flaky required check must be fixed or quarantined through a separate owned, time-bounded Linear issue; never skip it silently.

## Change discipline

- Inspect nearby code and preserve unrelated user changes. Keep edits narrowly scoped to the issue.
- Prefer clear modules and explicit types over broad rewrites or premature abstractions.
- Update API documentation, migrations, seed data, tests, privacy/security notes, and ADRs in the same PR when behavior changes.
- Do not fabricate acceptance evidence, benchmark results, security review, Figma approval, human evaluation, deployment verification, or pilot outcomes.
- Do not declare the refactor complete until every item in the `GOAL.md` definition of done is evidenced.

## Handoff expectations

At handoff, summarize the user-visible outcome, changed files, migrations or environment changes, security/privacy impact, tests actually run, and remaining risks or follow-up issues. Include the Linear identifier and PR/deployment state when applicable. Clearly distinguish verified facts from assumptions and unexecuted recommendations.
