# Malaysian SME Recruitment Platform Refactor

## Goal

Refactor the existing final-year project into a simple, secure, maintainable, and deployable recruitment web application dedicated to Malaysian SMEs.

The product must help an SME complete its core hiring workflow, from creating a job to reviewing and progressing applicants, with less manual screening work and clearer, human-controlled decisions. The initial business target is to reduce the time required to produce a useful shortlist by at least 50% during pilot evaluation.

Each SME will receive an independently deployed managed instance from the same versioned codebase. SME-specific source-code forks are not allowed.

## Product Principles

- Business value comes before technical novelty.
- Simple workflows and maintainable architecture are preferred over feature breadth.
- AI assists people; it does not make final hiring decisions.
- The first production release is a responsive web application only.
- Frontend implementation must follow an approved Figma design.
- Security, privacy, accessibility, testing, and deployment are part of the feature, not follow-up work.
- Linear is the source of truth for delivery status, while pull requests are the source of truth for code review.

## Users and Responsibilities

### Job Seeker

- Create and maintain a profile.
- Upload a resume and review or correct AI-extracted information.
- Browse jobs, apply, and track application status.
- Withdraw applications and request deletion of personal data where applicable.

### Recruiter

- Draft and publish jobs.
- Review and approve AI-suggested job requirements.
- Review applicants, explainable match assessments, and supporting resume evidence.
- Move applicants through the hiring pipeline.
- Generate interview-question suggestions for human review.

### SME Admin

- Manage the SME profile and application settings.
- Invite, deactivate, and manage recruiters.
- Govern jobs, audit activity, AI usage, and retention settings.
- Review operational health without receiving unrestricted access to data unrelated to administrative duties.

The Admin role must be assigned through a protected invitation or provisioning process. It must never be selectable during public registration.

## Version 1 Scope

The first deployable release must support this complete workflow:

1. Provision an SME instance and its first SME Admin.
2. Configure the SME profile and invite recruiters.
3. Draft a job description and selection criteria with optional AI assistance.
4. Review, edit, and approve all AI-generated job content before publishing.
5. Allow a job seeker to register, upload a resume, review extracted information, and apply.
6. Process every supported resume through one unified asynchronous pipeline.
7. Produce an evidence-backed match assessment between the approved job criteria and applicant data.
8. Let recruiters review applicants, create a shortlist, update stages, and generate interview-question suggestions.
9. Notify users about relevant application events.
10. Record sensitive administrative, hiring, and AI actions in an audit trail.

The following are explicitly out of scope for version 1:

- Native mobile applications.
- A shared multi-tenant SaaS deployment.
- A cross-customer platform-admin control plane.
- Recruiter copilot chat.
- Autonomous rejection, shortlisting, stage changes, or candidate communications.
- Advanced analytics, payroll, onboarding, and full HRIS functionality.
- Per-SME code forks or bespoke feature branches.

## Target Architecture

### Frontend

- Use Next.js, React, and TypeScript with strict type checking.
- Keep the frontend responsible for presentation, browser state, accessibility, and calling documented backend APIs.
- Do not place core business rules, privileged database access, or AI orchestration in Next.js routes or server actions.
- Generate or validate frontend API types from the FastAPI OpenAPI contract to prevent contract drift.
- Prefer server-rendered initial data where appropriate and use URL-backed pagination, search, and filters for scalable list views.

### Backend

- Use Python and FastAPI as a modular monolith for business logic, authorization, database access, file handling, and AI orchestration.
- Expose authenticated, versioned endpoints under `/api/v1`.
- Validate Supabase JWTs and role permissions on every protected operation.
- Use a worker or managed background-job mechanism for resume processing and other long-running AI operations.
- Make jobs idempotent, retryable, observable, and safe to resume after failure.
- Return structured errors without exposing stack traces, secrets, provider payloads, or personal data.

### Managed Deployment

Each SME instance will use:

- Managed Next.js hosting for the frontend.
- A containerized FastAPI API and background worker on a managed container platform.
- A dedicated managed Supabase project for Auth, PostgreSQL, and Storage.
- Separate development, staging, and production environments.

The final platform choice must be recorded in an architecture decision after a deployment spike validates Malaysian latency, operational cost, region availability, backups, logs, and rollback support.

## AI and Resume Processing

Remove the current separate image and PDF processing pipelines, custom OCR/layout/classification code, and heavyweight local ML dependencies after the replacement passes its acceptance tests.

Replace `/api/py/process-image` and `/api/py/process-pdf` with one authenticated resume-ingestion contract that:

- Accepts only explicitly supported PDF, JPG, and PNG files.
- Validates file signature, MIME type, file size, and page count.
- Stores the original file using a stable private storage object key, not a long-lived signed URL.
- Creates an asynchronous processing record and exposes processing status.
- Extracts structured resume data through a GenAI provider adapter.
- Validates provider output against a versioned schema.
- Presents extracted data to the job seeker for correction and approval.
- Records provider, model, prompt version, schema version, token usage, estimated cost, latency, confidence, warnings, and errors.

The guided AI feature set for version 1 is limited to:

- Job-description and selection-criteria drafting.
- Structured resume extraction.
- Explainable applicant-to-job matching.
- Interview-question suggestions.

AI output must:

- Be treated as a draft or recommendation until a person approves it.
- Cite the job criteria and resume evidence supporting a match assessment.
- Avoid using or inferring protected characteristics in hiring recommendations.
- Support correction, override, and regeneration.
- Be traceable through audit and AI-processing records.
- Never automatically reject, shortlist, progress, or contact a candidate.

### Provider Selection

Do not couple the product directly to one GenAI vendor. Benchmark suitable managed APIs using consented, anonymized, or synthetic Malaysian resumes and job descriptions in English and Bahasa Malaysia.

Use this weighted selection score:

- Extraction and recommendation quality: 45%.
- Privacy, retention, governance, and contractual suitability: 25%.
- Cost: 15%.
- Latency, availability, and structured-output reliability: 15%.

The selected provider must achieve at least 90% F1 on the agreed structured resume fields. Matching quality must also be compared with human recruiter judgments and documented before release. Provider selection and fallback behavior must be recorded in an architecture decision.

## Database Redesign

Treat existing development data as disposable. Replace the current schema dump with ordered, repeatable Supabase migrations and a deterministic development seed.

Use relational tables for stable business entities and JSONB only for versioned AI payloads where normalization would not create useful business constraints.

The redesigned model must include these concepts:

- `organizations`: the SME represented by an installation.
- `profiles`: application identity linked one-to-one with Supabase Auth.
- `organization_memberships`: protected SME staff membership with `admin` or `recruiter` roles.
- `candidate_profiles`: job-seeker-specific profile data.
- `jobs` and `job_requirements`: approved vacancies and structured selection criteria.
- `resumes`: private file metadata, ownership, status, and retention state.
- `resume_processing_attempts`: versioned AI processing status, result payload, metrics, and failures.
- `applications`: the candidate/job/resume relationship and hiring stage.
- `match_assessments`: versioned score, explanation, evidence, and recruiter override.
- `interview_guides`: approved or draft AI-assisted interview material.
- `notifications`: user-facing application events.
- `audit_events`: security, administrative, hiring, and AI actions.

The schema must:

- Use UUID primary keys consistently unless an external constraint requires otherwise.
- Store salary as nullable numeric minimum and maximum values in MYR, not free-form text.
- Prevent more than one active application by the same candidate for the same job.
- Add explicit foreign keys, lifecycle timestamps, status constraints, and indexes for all access-control and common query columns.
- Keep one organization per initial SME deployment while retaining organization ownership in the model for repeatable provisioning and defense in depth.
- Store private storage object paths rather than expiring or long-lived signed URLs.
- Preserve processing and recommendation history instead of overwriting AI results in place.

## Security and Privacy Gates

Security remediation is Phase 0 and blocks all feature development.

- Revoke and rotate every live-looking Supabase, Gmail, Roboflow, and related credential currently present in repository documentation or history.
- Replace committed values with documented placeholders in `.env.example`.
- Remove exposed secrets from Git history where necessary and enable automated secret scanning.
- Never expose a Supabase service-role or secret key to frontend code.
- Enable Row Level Security on every table in an exposed schema and add explicit role/ownership policies.
- Give update policies both row-selection and post-update checks.
- Restrict database grants and create private storage policies for resumes and profile assets.
- Test that job seekers, recruiters, and SME Admins cannot access unauthorized data.
- Restrict CORS to approved frontend origins.
- Add API authentication, rate limits, upload limits, safe logging, log redaction, and dependency scanning.
- Define consent, retention, export, and deletion rules for resumes and applications.
- Review GenAI provider handling of personal data against Malaysian PDPA obligations before using real applicant data.
- Document backup, restore, incident response, and credential ownership.

## Design-First Frontend Delivery

No feature UI may be implemented before its Figma design is approved.

The Figma deliverable must define:

- Information architecture and core flows for all three roles.
- Responsive desktop, tablet, and mobile-web behavior.
- Design tokens for typography, color, spacing, elevation, radius, and motion.
- Accessible reusable components and their interactive states.
- Loading, empty, validation, error, retry, success, disabled, and permission-denied states.
- Candidate consent and AI-review experiences.
- Recruiter match explanations and evidence presentation.
- SME Admin membership, audit, and usage screens.

Frontend acceptance requires WCAG 2.2 AA behavior, keyboard navigation, visible focus, semantic controls, accessible names, sufficient contrast, and screen-reader-friendly status updates.

## Delivery Milestones

### 0. Security Baseline

- Rotate exposed credentials and clean documentation/history.
- Add environment validation, secret scanning, and safe local setup instructions.
- Protect `main` and establish required pull-request checks.

### 1. Product, Design, and AI Validation

- Baseline the current manual time-to-shortlist.
- Approve the role flows and Figma prototype.
- Create the Malaysian evaluation dataset and provider benchmark.
- Record the provider and deployment architecture decisions.

### 2. Platform Foundation

- Establish the TypeScript frontend/Python backend boundary.
- Implement the new migrations, authorization model, RLS, storage policies, and audit foundation.
- Add versioned API contracts, background processing, observability, and test infrastructure.

### 3. Core Hiring Workflow

- Build SME provisioning, authentication, recruiter invitations, job creation, and publishing.
- Build candidate registration, unified resume processing, review/correction, and applications.
- Build explainable matching, applicant review, pipeline management, notifications, and interview guides.

### 4. SME Administration and Governance

- Build recruiter management, company settings, audit review, AI-usage visibility, retention controls, and operational states.

### 5. Hardening and Production Launch

- Complete performance, accessibility, security, AI-quality, and recovery testing.
- Deploy staging and run acceptance testing with representative SME workflows.
- Deploy production, run smoke tests, verify monitoring and backups, and record rollback evidence.

## Linear, Branch, and Pull Request Workflow

Use the existing Linear team `Vin Sen` (`VIN`) and project `AI Recruitment App`.

- Create a Linear issue with acceptance criteria before starting a change.
- Organize issues under milestones matching the delivery phases in this document.
- Move an issue to the active state when implementation starts.
- Create a focused branch named `feat/VIN-123-short-description`, `fix/VIN-123-short-description`, or `chore/VIN-123-short-description`.
- Include the Linear identifier in commits and the pull-request title.
- Link the pull request to its Linear issue and update the issue when the PR opens, becomes blocked, merges, and deploys.
- Do not push directly to `main`.
- Require automated checks and human review before merge.
- Use squash merge so the main history remains understandable.
- Keep pull requests small enough to review and roll back safely.

## Required Test Gates

Every pull request must pass the checks relevant to its risk. Required project-level gates are:

### Frontend

- Formatting and ESLint.
- Strict TypeScript checking.
- Unit and component tests.
- Accessibility tests.
- Visual regression against approved designs.
- Production build.
- Playwright tests for critical role workflows.

### Backend

- Formatting, linting, and type checking.
- Unit tests for business and authorization rules.
- Authenticated API contract and integration tests.
- File validation, background-job retry, timeout, and idempotency tests.
- Mocked provider tests in normal CI and controlled live-provider evaluations outside routine PR execution.

### Database and Security

- Build the database from empty using committed migrations.
- Verify constraints and seed behavior.
- Test every RLS and storage policy, including explicit unauthorized-role denial cases.
- Run dependency, static security, and secret scans.

### AI Quality

- Run the versioned Malaysian resume extraction evaluation.
- Test malformed, multilingual, scanned, image-based, multi-column, and incomplete resumes.
- Compare match recommendations with human judgments and check evidence traceability.
- Test provider timeouts, invalid structured output, rate limiting, and safe retry behavior.

### Release

- Pass staging acceptance tests for Job Seeker, Recruiter, and SME Admin workflows.
- Rehearse database backup and restore.
- Run production smoke tests after deployment.
- Verify health checks, logs, alerts, AI usage metrics, and rollback instructions.

No required check may be skipped to merge a pull request. A flaky check must be fixed or explicitly quarantined through a separate Linear issue with an owner and deadline; it must not be silently ignored.

## Definition of Done

The refactor goal is achieved only when:

- A Malaysian SME can provision and operate its own managed instance without a source-code fork.
- All three roles can complete their critical workflows through the deployed web application.
- The old image/PDF-specific processing and custom local ML pipeline have been removed.
- Resume extraction meets the agreed quality threshold and requires candidate review.
- Recruiters receive explainable, evidence-backed assistance while retaining every hiring decision.
- The redesigned database is reproducible from migrations and passes authorization tests.
- No known critical or high-severity security issue remains open.
- Required automated tests and production builds pass.
- Figma-approved responsive and accessible designs are implemented.
- Staging and production deployments, monitoring, backups, smoke tests, and rollback procedures are verified.
- Pilot measurement demonstrates at least a 50% reduction in time-to-useful-shortlist, or the gap is documented with an approved remediation plan before declaring success.
- Linear milestones, issues, pull requests, architecture decisions, and deployment evidence provide a clear history of the work.
