import { describe, expect, it } from "vitest";
import { createPublicConfig } from "../../src/config/public-config";
import { createServerConfig } from "../../src/config/server-config";

const VALID_PUBLIC_INPUT = {
  nodeEnv: "production",
  siteUrl: "https://app.example.test",
  apiUrl: "https://api.example.test",
  supabaseUrl: "https://project.example.test",
  supabaseAnonKey: "sb_publishable_vin13_test_only",
} as const;

const VALID_SERVER_INPUT = {
  supabaseServiceRoleKey: "sb_secret_vin13_test_only",
  gmailUsername: "mailer@example.test",
  gmailAppPassword: "vin13-test-app-password",
} as const;

function createJwt(role: string): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: "supabase", role })}.synthetic-signature`;
}

function captureError(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }

  throw new Error("Expected configuration validation to fail.");
}

describe("public runtime configuration", () => {
  it("normalizes valid production origins and freezes the result", () => {
    const config = createPublicConfig({
      ...VALID_PUBLIC_INPUT,
      siteUrl: "https://app.example.test/",
      apiUrl: "https://api.example.test/",
    });

    expect(config).toEqual({
      siteOrigin: "https://app.example.test",
      apiOrigin: "https://api.example.test",
      supabaseUrl: "https://project.example.test",
      supabaseAnonKey: "sb_publishable_vin13_test_only",
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it("allows explicit HTTP loopback origins only in development", () => {
    const config = createPublicConfig({
      ...VALID_PUBLIC_INPUT,
      nodeEnv: "development",
      siteUrl: "http://localhost:3000",
      apiUrl: "http://127.0.0.1:8000",
      supabaseUrl: "http://127.0.0.1:54321",
    });

    expect(config.siteOrigin).toBe("http://localhost:3000");
    expect(config.apiOrigin).toBe("http://127.0.0.1:8000");
    expect(config.supabaseUrl).toBe("http://127.0.0.1:54321");
  });

  it("reports all missing public variables without reporting values", () => {
    const error = captureError(() =>
      createPublicConfig({
        nodeEnv: "production",
        siteUrl: undefined,
        apiUrl: "",
        supabaseUrl: "   ",
        supabaseAnonKey: undefined,
      }),
    );

    expect(error.message).toContain("NEXT_PUBLIC_SITE_URL must be set");
    expect(error.message).toContain("NEXT_PUBLIC_API_URL must be set");
    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_URL must be set");
    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY must be set");
  });

  it.each([
    ["relative URL", "/api"],
    ["path", "https://api.example.test/v1"],
    ["query", "https://api.example.test?debug=true"],
    ["credentials", "https://user:password@api.example.test"],
    ["placeholder", "https://<api-host>"],
    ["embedded placeholder", "https://your-api.example.test"],
  ])("rejects an API origin containing a %s", (_case, apiUrl) => {
    expect(() =>
      createPublicConfig({ ...VALID_PUBLIC_INPUT, apiUrl }),
    ).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it.each([
    ["an HTTP remote origin", "http://api.example.test"],
    ["an HTTP loopback origin", "http://127.0.0.1:8000"],
    ["an HTTPS loopback origin", "https://localhost:8443"],
    ["a trailing-dot loopback origin", "https://localhost.:8443"],
    ["a reserved localhost subdomain", "https://api.localhost"],
    ["an IPv4-mapped IPv6 loopback origin", "https://[::ffff:127.0.0.1]"],
  ])("rejects %s in production", (_case, apiUrl) => {
    expect(() =>
      createPublicConfig({ ...VALID_PUBLIC_INPUT, apiUrl }),
    ).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it("accepts a legacy anon JWT but rejects privileged keys in public config", () => {
    expect(
      createPublicConfig({
        ...VALID_PUBLIC_INPUT,
        supabaseAnonKey: createJwt("anon"),
      }).supabaseAnonKey,
    ).toBe(createJwt("anon"));

    const secret = "sb_secret_do_not_expose";
    const error = captureError(() =>
      createPublicConfig({ ...VALID_PUBLIC_INPUT, supabaseAnonKey: secret }),
    );

    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    expect(error.message).not.toContain(secret);
    expect(() =>
      createPublicConfig({
        ...VALID_PUBLIC_INPUT,
        supabaseAnonKey: createJwt("service_role"),
      }),
    ).toThrow(/never a secret or service-role key/);
  });

  it("rejects the documented placeholder form", () => {
    expect(() =>
      createPublicConfig({
        ...VALID_PUBLIC_INPUT,
        supabaseAnonKey: "replace-with-rotated-anon-key",
      }),
    ).toThrow(/placeholder value/);
  });

  it("rejects identical site and API origins", () => {
    expect(() =>
      createPublicConfig({
        ...VALID_PUBLIC_INPUT,
        apiUrl: VALID_PUBLIC_INPUT.siteUrl,
      }),
    ).toThrow(/prevent a recursive API rewrite/);
  });

  it.each([
    "sb_publishable_",
    "sb_publishable_short",
    "sb_publishable_invalid value",
    "sb_publishable_invalid!value",
    `${createJwt("anon")}.extra`,
  ])("rejects malformed public Supabase key %s", (supabaseAnonKey) => {
    expect(() =>
      createPublicConfig({ ...VALID_PUBLIC_INPUT, supabaseAnonKey }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  });
});

describe("server-only runtime configuration", () => {
  it("reports every missing server variable without reporting values", () => {
    const error = captureError(() =>
      createServerConfig({
        supabaseServiceRoleKey: undefined,
        gmailUsername: "",
        gmailAppPassword: "   ",
      }),
    );

    expect(error.message).toContain("SUPABASE_SERVICE_ROLE_KEY must be set");
    expect(error.message).toContain("GMAIL_USERNAME must be set");
    expect(error.message).toContain("GMAIL_APP_PASSWORD must be set");
  });

  it("accepts current secret keys and legacy service-role JWTs", () => {
    expect(createServerConfig(VALID_SERVER_INPUT)).toMatchObject({
      supabaseServiceRoleKey: "sb_secret_vin13_test_only",
      gmailUsername: "mailer@example.test",
      gmailAppPassword: "vin13-test-app-password",
    });
    expect(
      createServerConfig({
        ...VALID_SERVER_INPUT,
        supabaseServiceRoleKey: createJwt("service_role"),
      }).supabaseServiceRoleKey,
    ).toBe(createJwt("service_role"));
  });

  it("rejects a public Supabase key in the privileged slot", () => {
    const publicKey = "sb_publishable_do_not_elevate";
    const error = captureError(() =>
      createServerConfig({
        ...VALID_SERVER_INPUT,
        supabaseServiceRoleKey: publicKey,
      }),
    );

    expect(error.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(error.message).not.toContain(publicKey);
  });

  it.each([
    "sb_secret_",
    "sb_secret_short",
    "sb_secret_invalid value",
    "sb_secret_invalid!value",
    "sb_secret_replace-me",
    `${createJwt("service_role")}.extra`,
  ])("rejects malformed server Supabase key %s", (supabaseServiceRoleKey) => {
    expect(() =>
      createServerConfig({ ...VALID_SERVER_INPUT, supabaseServiceRoleKey }),
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("rejects malformed and placeholder email configuration", () => {
    const password = "replace-me";
    const error = captureError(() =>
      createServerConfig({
        ...VALID_SERVER_INPUT,
        gmailUsername: "not-an-email",
        gmailAppPassword: password,
      }),
    );

    expect(error.message).toContain("GMAIL_USERNAME must be a valid email address");
    expect(error.message).toContain(
      "GMAIL_APP_PASSWORD must not contain a placeholder value",
    );
    expect(error.message).not.toContain(password);
  });
});
