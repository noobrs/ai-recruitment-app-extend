import { createServerClient } from "@supabase/ssr";
import {
  getRedirectUrl,
  getRewrittenUrl,
  isRewrite,
  unstable_doesMiddlewareMatch,
  unstable_getResponseFromNextConfig,
} from "next/experimental/testing/server";
import { NextRequest, type NextResponse } from "next/server";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const configEnvironment = vi.hoisted(() => {
  const previousSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.example.test";

  return { previousSupabaseUrl };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

import nextConfig from "../../next.config";
import { config as middlewareConfig } from "../../src/middleware";
import { updateSession } from "../../src/utils/supabase/middleware";

const APP_ORIGIN = "https://app.example.test";

afterAll(() => {
  if (configEnvironment.previousSupabaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL =
      configEnvironment.previousSupabaseUrl;
  }
});

interface MockUser {
  id: string;
  user_metadata?: {
    reset_password?: boolean;
  };
}

interface MockProfile {
  role: "jobseeker" | "recruiter" | null;
  status: "active" | "pending" | null;
}

interface CookieToSet {
  name: string;
  value: string;
  options?: {
    httpOnly?: boolean;
    path?: string;
    sameSite?: "lax" | "strict" | "none";
    secure?: boolean;
  };
}

interface CookieAdapter {
  getAll(): Array<{ name: string; value: string }>;
  setAll(cookies: CookieToSet[]): void;
}

interface SupabaseScenario {
  user?: MockUser | null;
  profile?: MockProfile | null;
  refreshCookie?: boolean;
}

function createRequest(pathname: string, cookie?: string) {
  return new NextRequest(new URL(pathname, APP_ORIGIN), {
    headers: cookie ? { cookie } : undefined,
  });
}

function expectRedirectPath(response: NextResponse, pathname: string) {
  const redirectUrl = getRedirectUrl(response);

  expect(redirectUrl).not.toBeNull();
  expect(new URL(redirectUrl ?? APP_ORIGIN).pathname).toBe(pathname);
}

function expectMiddlewareContinuation(response: NextResponse) {
  expect(getRedirectUrl(response)).toBeNull();
  expect(response.headers.get("x-middleware-next")).toBe("1");
}

async function getConfiguredRewrite(source: string) {
  const rewrites = await nextConfig.rewrites?.();
  const rules = Array.isArray(rewrites)
    ? rewrites
    : [
        ...(rewrites?.beforeFiles ?? []),
        ...(rewrites?.afterFiles ?? []),
        ...(rewrites?.fallback ?? []),
      ];

  return rules.find((rule) => rule.source === source);
}

function arrangeSupabase({
  user = null,
  profile = null,
  refreshCookie = false,
}: SupabaseScenario = {}) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: profile });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const getUser = vi.fn();
  let incomingCookies: Array<{ name: string; value: string }> = [];

  vi.mocked(createServerClient).mockImplementation((_url, _key, options) => {
    const cookieAdapter = (
      options as unknown as { cookies: CookieAdapter }
    ).cookies;

    incomingCookies = cookieAdapter.getAll();
    getUser.mockImplementation(async () => {
      if (refreshCookie) {
        cookieAdapter.setAll([
          {
            name: "sb-session",
            value: "refreshed-test-session",
            options: {
              httpOnly: true,
              path: "/",
              sameSite: "lax",
              secure: true,
            },
          },
        ]);
      }

      return { data: { user } };
    });

    return {
      auth: { getUser },
      from,
    } as never;
  });

  return {
    eq,
    from,
    getIncomingCookies: () => incomingCookies,
    getUser,
    maybeSingle,
    select,
  };
}

describe("middleware matcher", () => {
  it("matches protected dynamic routes", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config: middlewareConfig,
        url: `${APP_ORIGIN}/recruiter/posts/job-42/edit`,
      }),
    ).toBe(true);
  });

  it("matches protected RSC-prefetch requests", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config: middlewareConfig,
        url: `${APP_ORIGIN}/jobseeker/jobs/view/job-42?_rsc=route-state`,
        headers: {
          "next-router-prefetch": "1",
          purpose: "prefetch",
        },
      }),
    ).toBe(true);
  });

  it.each([
    "/_next/static/chunks/app.js",
    "/_next/image?url=%2Fimages%2Flogo.png&w=640&q=75",
    "/favicon.ico",
    "/images/company-logo.png",
    "/images/company-logo.jpg",
    "/images/company-logo.jpeg",
    "/images/company-logo.gif",
    "/images/company-logo.webp",
    "/images/company-logo.svg",
  ])("excludes infrastructure and image request %s", (pathname) => {
    expect(
      unstable_doesMiddlewareMatch({
        config: middlewareConfig,
        url: `${APP_ORIGIN}${pathname}`,
      }),
    ).toBe(false);
  });
});

describe("Supabase session middleware", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-publishable-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("redirects an unauthenticated protected request to login", async () => {
    const { getUser } = arrangeSupabase();

    const response = await updateSession(
      createRequest("/recruiter/posts/job-42/edit"),
    );

    expectRedirectPath(response, "/auth/login");
    expect(getUser).toHaveBeenCalledOnce();
  });

  it("enforces role boundaries and permits the matching role", async () => {
    const scenario = arrangeSupabase({
      user: { id: "user-1" },
      profile: { role: "jobseeker", status: "active" },
    });

    const recruiterResponse = await updateSession(
      createRequest("/recruiter/dashboard"),
    );
    const jobseekerResponse = await updateSession(
      createRequest("/jobseeker/dashboard"),
    );

    expectRedirectPath(recruiterResponse, "/auth/login");
    expectMiddlewareContinuation(jobseekerResponse);
    expect(scenario.from).toHaveBeenCalledWith("users");
    expect(scenario.select).toHaveBeenCalledWith("role,status");
    expect(scenario.eq).toHaveBeenCalledWith("id", "user-1");
    expect(scenario.maybeSingle).toHaveBeenCalled();
  });

  it("redirects an active authenticated user away from auth pages", async () => {
    arrangeSupabase({
      user: { id: "recruiter-1" },
      profile: { role: "recruiter", status: "active" },
    });

    const response = await updateSession(createRequest("/auth/login"));

    expectRedirectPath(response, "/recruiter/dashboard");
  });

  it("keeps pending users in onboarding and verification flows", async () => {
    arrangeSupabase({
      user: { id: "pending-user" },
      profile: { role: "jobseeker", status: "pending" },
    });

    const protectedResponse = await updateSession(
      createRequest("/jobseeker/dashboard"),
    );
    const onboardingResponse = await updateSession(
      createRequest("/auth/onboarding"),
    );
    const verificationResponse = await updateSession(
      createRequest("/auth/verify/jobseeker"),
    );

    expectRedirectPath(protectedResponse, "/auth/onboarding");
    expectMiddlewareContinuation(onboardingResponse);
    expectMiddlewareContinuation(verificationResponse);
  });

  it("locks password-reset sessions to the reset page", async () => {
    arrangeSupabase({
      user: {
        id: "reset-user",
        user_metadata: { reset_password: true },
      },
      profile: { role: "jobseeker", status: "active" },
    });

    const protectedResponse = await updateSession(
      createRequest("/jobseeker/dashboard"),
    );
    const resetResponse = await updateSession(
      createRequest("/auth/reset-password"),
    );

    expectRedirectPath(protectedResponse, "/auth/reset-password");
    expectMiddlewareContinuation(resetResponse);
  });

  it("copies refreshed session cookies to the request and response", async () => {
    const request = createRequest(
      "/recruiter/dashboard",
      "sb-session=stale-test-session",
    );
    const scenario = arrangeSupabase({
      user: { id: "recruiter-1" },
      profile: { role: "recruiter", status: "active" },
      refreshCookie: true,
    });

    const response = await updateSession(request);

    expect(scenario.getIncomingCookies()).toContainEqual({
      name: "sb-session",
      value: "stale-test-session",
    });
    expect(request.cookies.get("sb-session")?.value).toBe(
      "refreshed-test-session",
    );
    expect(response.cookies.get("sb-session")?.value).toBe(
      "refreshed-test-session",
    );
    expectMiddlewareContinuation(response);
  });
});

describe("Next.js rewrites", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    {
      requestPath: "/api/py/resumes/status",
      source: "/api/py/:path*",
      configuredDestination: "http://127.0.0.1:8000/api/py/:path*",
      expectedPath: "/api/py/resumes/status",
    },
    {
      requestPath: "/docs",
      source: "/docs",
      configuredDestination: "http://127.0.0.1:8000/api/py/docs",
      expectedPath: "/api/py/docs",
    },
    {
      requestPath: "/openapi.json",
      source: "/openapi.json",
      configuredDestination: "http://127.0.0.1:8000/api/py/openapi.json",
      expectedPath: "/api/py/openapi.json",
    },
  ])(
    "rewrites $requestPath to the development API",
    async ({
      requestPath,
      source,
      configuredDestination,
      expectedPath,
    }) => {
      vi.stubEnv("NODE_ENV", "development");

      const configuredRewrite = await getConfiguredRewrite(source);
      const response = await unstable_getResponseFromNextConfig({
        url: `${APP_ORIGIN}${requestPath}`,
        nextConfig,
      });
      const rewrittenUrl = getRewrittenUrl(response);

      expect(configuredRewrite?.destination).toBe(configuredDestination);
      expect(isRewrite(response)).toBe(true);
      expect(rewrittenUrl).not.toBeNull();
      expect(new URL(rewrittenUrl ?? APP_ORIGIN).hostname).toBe("127.0.0.1");
      expect(new URL(rewrittenUrl ?? APP_ORIGIN).pathname).toBe(expectedPath);
    },
  );

  it.each([
    {
      requestPath: "/api/py/resumes/status",
      source: "/api/py/:path*",
      configuredDestination: "/api/",
      expectedPath: "/api/",
    },
    {
      requestPath: "/docs",
      source: "/docs",
      configuredDestination: "/api/py/docs",
      expectedPath: "/api/py/docs",
    },
    {
      requestPath: "/openapi.json",
      source: "/openapi.json",
      configuredDestination: "/api/py/openapi.json",
      expectedPath: "/api/py/openapi.json",
    },
  ])(
    "rewrites $requestPath to the managed production API path",
    async ({
      requestPath,
      source,
      configuredDestination,
      expectedPath,
    }) => {
      vi.stubEnv("NODE_ENV", "production");

      const configuredRewrite = await getConfiguredRewrite(source);
      const response = await unstable_getResponseFromNextConfig({
        url: `${APP_ORIGIN}${requestPath}`,
        nextConfig,
      });
      const rewrittenUrl = getRewrittenUrl(response);

      expect(configuredRewrite?.destination).toBe(configuredDestination);
      expect(isRewrite(response)).toBe(true);
      expect(rewrittenUrl).not.toBeNull();
      expect(new URL(rewrittenUrl ?? APP_ORIGIN).origin).toBe(APP_ORIGIN);
      expect(new URL(rewrittenUrl ?? APP_ORIGIN).pathname).toBe(expectedPath);
    },
  );
});

describe("Next.js image configuration", () => {
  it("allows only HTTPS public-storage image paths for one concrete project", () => {
    const remotePatterns = nextConfig.images?.remotePatterns;

    expect(remotePatterns).toHaveLength(1);

    const pattern = remotePatterns?.[0];

    expect(pattern).toMatchObject({
      protocol: "https",
      pathname: "/storage/v1/object/public/**",
    });
    expect(pattern?.hostname).toMatch(/^[a-z0-9.-]+$/);
    expect(pattern?.hostname).not.toMatch(/[?*]/);
    expect(pattern?.port ?? "").toBe("");
    expect(pattern?.search ?? "").toBe("");
  });
});
