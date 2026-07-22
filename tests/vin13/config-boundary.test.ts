import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as publicModule from "../../src/config/public";

const ROOT = resolve(import.meta.dirname, "../..");
const TEST_SERVICE_KEY = "sb_secret_vin13_test_only";
const TEST_EMAIL_PASSWORD = "test-app-password";

async function read(relativePath: string): Promise<string> {
  return readFile(resolve(ROOT, relativePath), "utf8");
}

describe("runtime configuration boundaries", () => {
  it("exports only the four approved browser-visible values", () => {
    expect(Object.keys(publicModule)).toEqual(["publicConfig"]);
    expect(Object.keys(publicModule.publicConfig).sort()).toEqual([
      "apiOrigin",
      "siteOrigin",
      "supabaseAnonKey",
      "supabaseUrl",
    ]);

    const serialized = JSON.stringify(publicModule);
    expect(serialized).not.toContain(TEST_SERVICE_KEY);
    expect(serialized).not.toContain(TEST_EMAIL_PASSWORD);
  });

  it.each([
    "src/config/server.ts",
    "src/utils/supabase/admin.ts",
    "src/utils/supabase/server.ts",
    "src/services/email.service.ts",
  ])("enforces a server-only marker in %s", async (relativePath) => {
    await expect(read(relativePath)).resolves.toMatch(
      /^import ["']server-only["'];/,
    );
  });

  it("keeps privileged environment names out of the public runtime module", async () => {
    const source = await read("src/config/public.ts");

    expect(source).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|GMAIL_APP_PASSWORD/);
  });

  it("keeps shared job types free of server runtime imports", async () => {
    const source = await read("src/types/job.types.ts");

    expect(source).not.toMatch(/supabase\/server|createClient|getAllJobsWithRelations/);
  });
});

describe("safe environment documentation", () => {
  it("tracks the exact environment contract with placeholders", async () => {
    const template = await read(".env.example");
    const names = [...template.matchAll(/^([A-Z0-9_]+)=/gm)].map(
      ([, name]) => name,
    );

    expect(names).toEqual([
      "NEXT_PUBLIC_SITE_URL",
      "NEXT_PUBLIC_API_URL",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "GMAIL_USERNAME",
      "GMAIL_APP_PASSWORD",
      "TESSERACT_PATH",
      "ROBOFLOW_API_URL",
      "ROBOFLOW_API_KEY",
      "ROBOFLOW_MODEL_ID",
      "HF_MODEL_ID",
    ]);
    expect(template).not.toMatch(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./);
    expect(template).toMatch(
      /^SUPABASE_SERVICE_ROLE_KEY=replace-with-rotated-service-role-key$/m,
    );
    expect(template).toMatch(
      /^GMAIL_APP_PASSWORD=replace-with-rotated-app-password$/m,
    );
    expect(template).toMatch(/^ROBOFLOW_API_KEY=replace-with-rotated-api-key$/m);
  });

  it("keeps real env files ignored while tracking the template", async () => {
    const gitignore = await read(".gitignore");

    expect(gitignore).toMatch(/^\.env\*$/m);
    expect(gitignore).toMatch(/^!\.env\.example$/m);
  });

  it("documents build-time visibility and outstanding credential rotation", async () => {
    const readme = await read("README.md");

    expect(readme).toContain("must be treated as compromised");
    expect(readme).toContain("NEXT_PUBLIC_*` values are frozen");
    expect(readme).toContain("Linear issue `VIN-6`");
    expect(readme).not.toMatch(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./);
  });
});
