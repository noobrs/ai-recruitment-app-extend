import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf8");

const legacyTables = [
  "application",
  "company",
  "job",
  "job_requirement",
  "job_seeker",
  "notification",
  "recruiter",
  "resume",
  "users",
] as const;

describe("VIN-8 database containment sources", () => {
  it("uses ordered migrations instead of the mutable legacy schema file", () => {
    expect(existsSync(join(process.cwd(), "supabase/schema.sql"))).toBe(false);
    expect(
      existsSync(
        join(
          process.cwd(),
          "supabase/migrations/20260722103833_legacy_schema_baseline.sql"
        )
      )
    ).toBe(true);
    expect(
      existsSync(
        join(
          process.cwd(),
          "supabase/migrations/20260722103838_emergency_deny_public_realtime_access.sql"
        )
      )
    ).toBe(true);
    expect(
      existsSync(
        join(
          process.cwd(),
          "supabase/migrations/20260722103839_emergency_deny_known_auth_path.sql"
        )
      )
    ).toBe(true);
    expect(
      existsSync(
        join(
          process.cwd(),
          "supabase/migrations/20260722103840_emergency_deny_legacy_access.sql"
        )
      )
    ).toBe(true);
    expect(
      existsSync(
        join(
          process.cwd(),
          "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
        )
      )
    ).toBe(true);
  });

  it("commits an unconditional deny boundary before drift preflights and regrants", () => {
    const publicEmergency = source(
      "supabase/migrations/20260722103838_emergency_deny_public_realtime_access.sql"
    );
    const authEmergency = source(
      "supabase/migrations/20260722103839_emergency_deny_known_auth_path.sql"
    );
    const storageEmergency = source(
      "supabase/migrations/20260722103840_emergency_deny_legacy_access.sql"
    );
    const containment = source(
      "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
    );

    expect(publicEmergency).toContain(
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;"
    );
    expect(publicEmergency).toContain(
      "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;"
    );
    expect(publicEmergency).toContain("DO $force_public_rls$");
    expect(publicEmergency).toContain("relation.relkind IN ('r', 'p')");
    expect(publicEmergency).toContain("DO $empty_realtime_publication$");
    expect(authEmergency).toContain(
      "DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;"
    );
    expect(storageEmergency).toContain(
      "DO $require_reviewed_auth_trigger_inventory$"
    );
    expect(storageEmergency.indexOf("$require_reviewed_auth_trigger_inventory$;")).toBeLessThan(
      storageEmergency.indexOf("$require_managed_storage_rls$;")
    );
    expect(storageEmergency).toContain(
      "REVOKE ALL ON TABLE storage.objects, storage.buckets"
    );
    expect(storageEmergency).toContain("DO $require_managed_storage_rls$");
    expect(storageEmergency).toContain(
      "VIN-8 emergency boundary requires RLS on managed Storage tables"
    );
    expect(
      storageEmergency.indexOf("$require_managed_storage_rls$;")
    ).toBeLessThan(
      storageEmergency.indexOf("CREATE POLICY vin8_emergency_deny_all")
    );
    expect(storageEmergency).toContain(
      "UPDATE storage.buckets SET public = false WHERE public;"
    );
    expect(storageEmergency).toContain("CREATE POLICY vin8_emergency_deny_all");
    expect(storageEmergency).toContain(
      "CREATE POLICY vin8_emergency_deny_buckets"
    );
    expect(storageEmergency).toContain("AS RESTRICTIVE");
    expect(publicEmergency).not.toContain("GRANT ");
    expect(authEmergency).not.toContain("GRANT ");
    expect(storageEmergency).not.toContain("GRANT ");
    expect(publicEmergency).not.toContain("DO $assert_");
    expect(storageEmergency).not.toContain("DO $assert_");
    expect(containment).toContain("DO $assert_storage_policy_inventory$");
    expect(containment).toContain("DO $assert_public_policy_inventory$");
    expect(containment).toContain("DO $assert_legacy_schema_fingerprint$");
    expect(containment).toContain("DO $assert_legacy_trigger_inventory$");
    expect(containment).toContain("DO $assert_authorization_constraints$");
    expect(containment).toContain("relation.relname = 'company'");
    expect(containment).not.toContain("expected_constraint_names");
    expect(containment).toContain(
      "expected.required_columns <> actual.columns"
    );
    expect(containment).not.toMatch(/GRANT SELECT ON TABLE\s+public\./);
    expect(containment).toContain(
      "Column grants ensure a later ALTER TABLE does not expose a new field."
    );
    expect(containment).toContain(
      "GRANT SELECT ON TABLE storage.buckets, storage.objects TO authenticated;"
    );

    const lastPreflight = Math.max(
      containment.indexOf("$assert_legacy_schema_fingerprint$;"),
      containment.indexOf("$assert_legacy_trigger_inventory$;"),
      containment.indexOf("$assert_authorization_constraints$;"),
      containment.indexOf("$assert_public_policy_inventory$;"),
      containment.indexOf("$assert_current_application_uniqueness$;"),
      containment.indexOf("$assert_stable_private_object_paths$;"),
      containment.indexOf("$assert_storage_policy_inventory$;")
    );
    const firstSelectiveGrant = containment.indexOf(
      "GRANT USAGE ON SCHEMA private TO authenticated;"
    );
    expect(lastPreflight).toBeGreaterThan(-1);
    expect(firstSelectiveGrant).toBeGreaterThan(lastPreflight);

    const duplicateNameFixture = source(
      "supabase/tests/upgrade/unreviewed_duplicate_name_constraint.sql"
    );
    expect(duplicateNameFixture).toContain("ADD CONSTRAINT users_pkey");
  });

  it("makes the baseline fail closed if a later migration cannot run", () => {
    const baseline = source(
      "supabase/migrations/20260722103833_legacy_schema_baseline.sql"
    );

    for (const table of legacyTables) {
      expect(baseline).toContain(
        `ALTER TABLE "public"."${table}" ENABLE ROW LEVEL SECURITY;`
      );
    }

    expect(baseline).toContain(
      'REVOKE ALL ON TABLE "public"."application" FROM "anon", "authenticated";'
    );
    expect(baseline).toContain(
      'REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM PUBLIC, "anon", "authenticated", "service_role";'
    );
    expect(baseline).toContain(
      'REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA "public" FROM PUBLIC, "anon", "authenticated", "service_role";'
    );
    expect(baseline).not.toMatch(
      /GRANT ALL ON (?:TABLE|SEQUENCE|FUNCTION).* TO (?:anon|authenticated)/
    );
    expect(baseline).not.toContain("ADD TABLE ONLY");
  });

  it("forces RLS and removes direct legacy access for every API role", () => {
    const containment = source(
      "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
    );

    for (const table of legacyTables) {
      expect(containment).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
      expect(containment).toContain(
        `ALTER TABLE public.${table} FORCE ROW LEVEL SECURITY;`
      );
    }

    expect(containment).toContain(
      "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;"
    );
    expect(containment).toContain(
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;"
    );
    expect(containment).not.toMatch(
      /GRANT ALL ON (?:TABLE|SEQUENCE|FUNCTION).* TO (?:anon|authenticated|service_role)/
    );
  });

  it("keeps all policies role-scoped and every update policy checked", () => {
    const containment = source(
      "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
    );
    const policies = containment.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    const updatePolicies = policies.filter((policy) =>
      policy.includes("FOR UPDATE")
    );

    expect(policies.length).toBeGreaterThan(0);
    expect(policies.every((policy) => /\bTO authenticated\b/.test(policy))).toBe(
      true
    );
    expect(updatePolicies.length).toBeGreaterThan(0);
    expect(
      updatePolicies.every(
        (policy) => policy.includes("USING") && policy.includes("WITH CHECK")
      )
    ).toBe(true);
  });

  it("uses private fixed-search-path helpers instead of public definer RPCs", () => {
    const containment = source(
      "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
    );

    expect(containment).toContain("CREATE SCHEMA IF NOT EXISTS private;");
    expect(containment).toMatch(
      /CREATE OR REPLACE FUNCTION private\.[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/
    );
    expect(containment).toContain(
      "REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated, service_role;"
    );
    expect(containment).toContain(
      "DROP FUNCTION IF EXISTS public.cleanup_incomplete_users(integer);"
    );
    expect(containment).toContain(
      "DROP FUNCTION IF EXISTS public.is_user_onboarded(uuid);"
    );

    const authTriggerDrop = containment.indexOf(
      "DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;"
    );
    const legacyAuthFunctionDrop = containment.indexOf(
      "DROP FUNCTION IF EXISTS public.handle_new_user();"
    );
    expect(authTriggerDrop).toBeGreaterThan(-1);
    expect(authTriggerDrop).toBeLessThan(legacyAuthFunctionDrop);
  });

  it("keeps Storage private and Realtime on the notification allowlist", () => {
    const containment = source(
      "supabase/migrations/20260722103841_deny_by_default_legacy_access.sql"
    );

    for (const bucket of [
      "profile-pictures",
      "resumes-original",
      "resumes-redacted",
    ]) {
      expect(containment).toContain(`'${bucket}'`);
    }
    expect(containment).toMatch(/\bfalse,\s+5242880,/);
    expect(containment).toContain(
      "(storage.foldername(name))[1] = (SELECT auth.uid())::text"
    );
    expect(containment).toContain(
      "ALTER PUBLICATION supabase_realtime SET (publish = 'insert, update');"
    );
    expect(containment).toContain(
      "ALTER PUBLICATION supabase_realtime ADD TABLE public.notification"
    );
    expect(containment).toContain("DO $assert_storage_policy_inventory$");
    expect(containment).toContain("DO $assert_current_application_uniqueness$");
    expect(containment).toContain("DO $assert_stable_private_object_paths$");

    const storageBoundary = containment.slice(
      containment.indexOf("-- Private object stores"),
      containment.indexOf("-- Realtime is")
    );
    expect(storageBoundary).not.toContain("FOR INSERT");
    expect(storageBoundary).not.toContain("FOR UPDATE");
    expect(storageBoundary).not.toContain("FOR DELETE");
    expect(storageBoundary).toContain(
      "(SELECT private.current_user_is_active_job_seeker())"
    );

    const realtimeAllowlist = containment.slice(
      containment.indexOf("DO $restrict_realtime$")
    );
    expect(realtimeAllowlist).not.toContain("schemaname = 'public'");
  });

  it("uses deterministic synthetic seed records and stable object paths", () => {
    const seed = source("supabase/seed.sql");

    expect(seed).toContain("candidate.one@example.test");
    expect(seed).toContain("forged.admin@example.test");
    expect(seed).not.toMatch(/@[a-z0-9.-]+\.(?:com|org|net|my)\b/i);
    expect(seed).toContain(
      "11111111-1111-4111-8111-111111111111/resume-one.pdf"
    );
    expect(seed).not.toMatch(/storage\/v1\/object\/sign/i);
  });

  it("provides a read-only platform-owner default-privilege evidence query", () => {
    const ownerEvidence = source(
      "supabase/owner/verify_public_default_privileges.sql"
    );

    expect(ownerEvidence).toContain("has_schema_privilege");
    expect(ownerEvidence).toContain("pg_catalog.acldefault");
    expect(ownerEvidence).toContain("LEFT JOIN pg_catalog.pg_default_acl");
    expect(ownerEvidence).toContain(
      "grantee.rolname IN ('anon', 'authenticated', 'service_role')"
    );
    expect(ownerEvidence).not.toMatch(/\b(?:ALTER|GRANT|REVOKE|DROP)\b/);
  });

  it("provides a read-only hard prerequisite check for managed Storage RLS", () => {
    const storageEvidence = source(
      "supabase/owner/verify_storage_rls.sql"
    );

    expect(storageEvidence).toContain("VALUES ('buckets'), ('objects')");
    expect(storageEvidence).toContain(
      "WHERE relation.oid IS NULL OR NOT relation.relrowsecurity"
    );
    expect(storageEvidence).not.toMatch(/\b(?:ALTER|GRANT|REVOKE|DROP)\b/);
  });

  it("provides a read-only hard prerequisite check for managed Auth triggers", () => {
    const authEvidence = source(
      "supabase/owner/verify_auth_user_triggers.sql"
    );

    expect(authEvidence).toContain("trigger.tgrelid = 'auth.users'::regclass");
    expect(authEvidence).toContain(
      "trigger.tgname <> 'on_auth_user_created'"
    );
    expect(authEvidence).not.toMatch(/\b(?:ALTER|GRANT|REVOKE|DROP)\b/);
  });

  it("uses the cookie-backed browser client for authenticated Realtime", () => {
    const realtime = source("src/utils/supabase/realtime.ts");

    expect(realtime).toContain("@/utils/supabase/client");
    expect(realtime).not.toContain("@supabase/supabase-js");
    expect(realtime).not.toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("stops legacy privileged uploads before Storage or provider I/O", () => {
    const profilePictureActions = source(
      "src/app/actions/profile-picture.actions.ts"
    );
    const resumeActions = source("src/app/actions/resume.actions.ts");
    const resumeService = source("src/services/resume.service.ts");
    const profileActions = source("src/app/jobseeker/profile/actions.ts");
    const applicationResumeStep = source(
      "src/components/jobseeker/jobs/apply/ResumeUploadStep.tsx"
    );

    expect(profilePictureActions).toContain(
      "Profile picture changes are temporarily unavailable"
    );
    expect(profilePictureActions).not.toContain("createAdminClient");
    expect(profilePictureActions).not.toContain(".storage");
    expect(resumeActions).toContain(
      "Resume uploads are temporarily unavailable"
    );
    expect(resumeActions).not.toContain("uploadResumeFile");
    expect(resumeService).not.toContain("createAdminClient");
    expect(resumeService).not.toContain("createSignedUrl");
    expect(resumeService).not.toContain("315360000");
    expect(profileActions).not.toContain("fetchFromFastAPI");
    expect(profileActions).not.toContain("/api/py/process-");
    expect(applicationResumeStep).toContain(
      "Resume uploads are temporarily unavailable"
    );
    expect(applicationResumeStep).not.toContain("fetchFromFastAPI");
    expect(applicationResumeStep).not.toContain("/api/py/process-");
  });
});
