import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  protectRoute: vi.fn(),
  getUserWithRoleStatus: vi.fn(),
  getUserStatus: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
  protectRoute: mocks.protectRoute,
}));

vi.mock("@/services/user.service", () => ({
  getUserWithRoleStatus: mocks.getUserWithRoleStatus,
  getUserStatus: mocks.getUserStatus,
}));

vi.mock("@/utils/utils", () => ({
  getErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : "Unknown error",
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import {
  forgotPasswordAction,
  registerAction,
  resetPasswordAction,
} from "@/app/actions/user.actions";
import { resendVerificationAction } from "@/app/actions/verification.actions";
import { completeOnboarding } from "@/app/auth/onboarding/actions";
import { GET as authCallback } from "@/app/api/auth/callback/route";

function registrationForm() {
  const formData = new FormData();
  formData.set("email", "candidate@example.test");
  formData.set("password", "synthetic-password");
  formData.set("confirmPassword", "synthetic-password");
  return formData;
}

function emailForm(email = "candidate@example.test") {
  const formData = new FormData();
  formData.set("email", email);
  return formData;
}

describe("VIN-7 public auth containment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    [
      "a new user",
      { data: { user: { id: "synthetic-user" } }, error: null },
    ],
    [
      "an obfuscated duplicate",
      { data: { user: { id: "obfuscated-user", identities: [] } }, error: null },
    ],
    [
      "an explicit duplicate error",
      { data: { user: null }, error: new Error("user_already_exists") },
    ],
    [
      "an email-exists error",
      { data: { user: null }, error: new Error("email_exists") },
    ],
    [
      "a rate-limit provider error",
      {
        data: { user: null },
        error: new Error("sensitive provider rate-limit detail"),
      },
    ],
  ])("normalizes registration for %s", async (_caseName, providerResult) => {
    const signUp = vi.fn().mockResolvedValue(providerResult);
    const resend = vi.fn();
    mocks.createClient.mockResolvedValue({ auth: { signUp, resend } });

    await expect(registerAction(registrationForm())).resolves.toEqual({
      redirectTo: "/auth/verify?email=candidate%40example.test",
    });

    expect(signUp).toHaveBeenCalledTimes(1);
    expect(signUp).toHaveBeenCalledWith({
      email: "candidate@example.test",
      password: "synthetic-password",
      options: {
        emailRedirectTo: "https://app.example.test/auth/onboarding",
      },
    });
    expect(resend).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("normalizes a thrown registration-provider failure", async () => {
    const signUp = vi
      .fn()
      .mockRejectedValue(new Error("sensitive registration provider detail"));
    mocks.createClient.mockResolvedValue({ auth: { signUp } });

    await expect(registerAction(registrationForm())).resolves.toEqual({
      redirectTo: "/auth/verify?email=candidate%40example.test",
    });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects malformed registration input before Supabase I/O", async () => {
    const formData = registrationForm();
    formData.set("email", "not-an-email");

    await expect(registerAction(formData)).resolves.toEqual({
      errorMessage: "Please enter a valid email address",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it.each([
    ["success", { data: {}, error: null }],
    ["unknown user", { data: {}, error: new Error("user_not_found") }],
    [
      "provider failure",
      { data: {}, error: new Error("sensitive reset provider detail") },
    ],
  ])("normalizes forgot-password provider %s", async (_caseName, result) => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue(result);
    mocks.createClient.mockResolvedValue({ auth: { resetPasswordForEmail } });

    await expect(
      forgotPasswordAction(emailForm())
    ).resolves.toEqual({ errorMessage: null });
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "candidate@example.test",
      {
        redirectTo: "https://app.example.test/auth/reset-password",
      }
    );
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("requires the recovery UX marker before changing a password", async () => {
    const updateUser = vi.fn();
    const signOut = vi.fn();
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: "synthetic-user",
              user_metadata: { reset_password: false },
            },
          },
        }),
        updateUser,
        signOut,
      },
    });
    const formData = new FormData();
    formData.set("password", "synthetic-password");

    await expect(resetPasswordAction(formData)).resolves.toEqual({
      errorMessage: "A valid password reset session is required",
    });
    expect(updateUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("clears reset mode and signs out after a password reset", async () => {
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: "synthetic-user",
              user_metadata: { reset_password: true },
            },
          },
        }),
        updateUser,
        signOut,
      },
    });
    const formData = new FormData();
    formData.set("password", "synthetic-password");

    await expect(resetPasswordAction(formData)).resolves.toEqual({
      errorMessage: null,
    });
    expect(updateUser).toHaveBeenCalledWith({
      password: "synthetic-password",
      data: { reset_password: false },
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("normalizes a thrown forgot-password provider failure", async () => {
    const resetPasswordForEmail = vi
      .fn()
      .mockRejectedValue(new Error("sensitive reset provider detail"));
    mocks.createClient.mockResolvedValue({ auth: { resetPasswordForEmail } });

    await expect(
      forgotPasswordAction(emailForm())
    ).resolves.toEqual({ errorMessage: null });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects a malformed recovery email before Supabase I/O", async () => {
    await expect(
      forgotPasswordAction(emailForm("not-an-email"))
    ).resolves.toEqual({
      errorMessage: "Please enter a valid email address",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it.each([
    ["success", { data: {}, error: null }],
    ["unknown user", { data: {}, error: new Error("user_not_found") }],
    ["confirmed user", { data: {}, error: new Error("already confirmed") }],
    ["rate limit", { data: {}, error: new Error("too many requests") }],
  ])("normalizes verification resend for %s", async (_caseName, result) => {
    const resend = vi.fn().mockResolvedValue(result);
    mocks.createClient.mockResolvedValue({ auth: { resend } });

    await expect(
      resendVerificationAction("candidate@example.test")
    ).resolves.toEqual({ success: true, error: null });
    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: "candidate@example.test",
      options: {
        emailRedirectTo: "https://app.example.test/auth/onboarding",
      },
    });
  });

  it("normalizes a thrown verification-resend failure", async () => {
    const resend = vi
      .fn()
      .mockRejectedValue(new Error("sensitive resend provider detail"));
    mocks.createClient.mockResolvedValue({ auth: { resend } });

    await expect(
      resendVerificationAction("candidate@example.test")
    ).resolves.toEqual({ success: true, error: null });
  });

  it("rejects a malformed resend email before Supabase I/O", async () => {
    await expect(
      resendVerificationAction("not-an-email")
    ).resolves.toEqual({ success: false, error: "Invalid email format" });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("uses the authenticated session client in the auth callback", async () => {
    const profileQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "synthetic-user", status: "pending", role: null },
        error: null,
      }),
    };
    const from = vi.fn().mockReturnValue(profileQuery);
    const exchangeCodeForSession = vi.fn().mockResolvedValue({ error: null });
    const getUser = vi.fn().mockResolvedValue({
      data: { user: { id: "synthetic-user" } },
    });
    mocks.createClient.mockResolvedValue({
      auth: { exchangeCodeForSession, getUser },
      from,
    });

    const response = await authCallback(
      new NextRequest(
        "https://app.example.test/api/auth/callback?code=synthetic-code"
      )
    );

    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/onboarding"
    );
    expect(from).toHaveBeenCalledWith("users");
    expect(profileQuery.eq).toHaveBeenCalledWith("id", "synthetic-user");
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});

describe("VIN-7 onboarding containment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const candidatePayload = {
    role: "jobseeker" as const,
    firstName: "  Test  ",
    lastName: "  Candidate  ",
    location: "  Kuala Lumpur  ",
    aboutMe: "  Secure hiring  ",
  };

  it("rejects recruiter onboarding before any I/O", async () => {
    await expect(
      completeOnboarding({
        ...candidatePayload,
        role: "recruiter",
      })
    ).resolves.toEqual({
      success: false,
      error: "Recruiter access requires protected administrator provisioning.",
    });

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a tampered role before any I/O", async () => {
    await expect(
      completeOnboarding({ ...candidatePayload, role: "admin" } as never)
    ).resolves.toEqual({
      success: false,
      error: "Recruiter access requires protected administrator provisioning.",
    });

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects blank candidate names before any I/O", async () => {
    await expect(
      completeOnboarding({
        ...candidatePayload,
        firstName: "   ",
      })
    ).resolves.toEqual({
      success: false,
      error: "First name and last name are required",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects tampered non-string candidate names before any I/O", async () => {
    await expect(
      completeOnboarding({
        ...candidatePayload,
        firstName: 123,
      } as never)
    ).resolves.toEqual({
      success: false,
      error: "First name and last name are required",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated candidate before table access", async () => {
    const from = vi.fn();
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: null,
        }),
      },
      from,
    });

    await expect(completeOnboarding(candidatePayload)).resolves.toEqual({
      success: false,
      error: "Unauthorized",
    });
    expect(from).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("does not activate a candidate when profile creation fails", async () => {
    const userQuery = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn(),
    };
    const jobSeekerQuery = {
      upsert: vi.fn().mockResolvedValue({
        error: new Error("sensitive profile database detail"),
      }),
    };
    const from = vi.fn((table: string) =>
      table === "job_seeker" ? jobSeekerQuery : userQuery
    );
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "synthetic-user" } },
          error: null,
        }),
      },
      from,
    });

    await expect(completeOnboarding(candidatePayload)).resolves.toEqual({
      success: false,
      error: "Failed to create job seeker profile",
    });
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("job_seeker");
    expect(userQuery.update).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("preserves candidate onboarding through the RLS-bound client", async () => {
    const userQuery = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "synthetic-user" },
        error: null,
      }),
    };
    const jobSeekerQuery = {
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };
    const from = vi.fn((table: string) => {
      if (table === "users") return userQuery;
      if (table === "job_seeker") return jobSeekerQuery;
      throw new Error(`Unexpected table: ${table}`);
    });
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "synthetic-user" } },
          error: null,
        }),
      },
      from,
    });

    await expect(completeOnboarding(candidatePayload)).resolves.toEqual({
      success: true,
    });

    expect(from.mock.calls.map(([table]) => table)).toEqual([
      "job_seeker",
      "users",
    ]);
    expect(userQuery.update).toHaveBeenCalledWith({
      role: "jobseeker",
      first_name: "Test",
      last_name: "Candidate",
      status: "active",
      updated_at: expect.any(String),
    });
    expect(userQuery.eq).toHaveBeenCalledWith("id", "synthetic-user");
    expect(userQuery.select).toHaveBeenCalledWith("id");
    expect(jobSeekerQuery.upsert).toHaveBeenCalledWith(
      {
        user_id: "synthetic-user",
        location: "Kuala Lumpur",
        about_me: "Secure hiring",
      },
      { onConflict: "user_id" }
    );
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/auth/onboarding");
  });

  it("does not report success when no candidate user row is updated", async () => {
    const userQuery = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const jobSeekerQuery = {
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };
    const from = vi.fn((table: string) =>
      table === "job_seeker" ? jobSeekerQuery : userQuery
    );
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "synthetic-user" } },
          error: null,
        }),
      },
      from,
    });

    await expect(completeOnboarding(candidatePayload)).resolves.toEqual({
      success: false,
      error: "Failed to update user profile",
    });
    expect(userQuery.maybeSingle).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("VIN-7 source boundaries", () => {
  const source = (path: string) =>
    readFileSync(join(process.cwd(), path), "utf8");

  it("keeps the contained server-side auth paths free of admin-client access", () => {
    const files = [
      "src/app/actions/user.actions.ts",
      "src/app/actions/verification.actions.ts",
      "src/app/auth/onboarding/actions.ts",
      "src/app/api/auth/callback/route.ts",
    ];

    for (const file of files) {
      const contents = source(file);
      expect(contents).not.toContain("@/utils/supabase/admin");
      expect(contents).not.toContain("createAdminClient");
      expect(contents).not.toContain("auth.admin");
      expect(contents).not.toContain("listUsers");
    }
  });

  it("keeps recruiter self-service unavailable in the onboarding UI", () => {
    const client = source("src/app/auth/onboarding/OnboardingClient.tsx");
    const roleSelection = source(
      "src/components/auth/onboarding/RoleSelection.tsx"
    );
    const recruiterOption = roleSelection.slice(
      roleSelection.indexOf("{/* Recruiter Option */}"),
      roleSelection.indexOf("</button>", roleSelection.indexOf("{/* Recruiter Option */}"))
    );

    expect(client).toContain("JobSeekerOnboarding");
    expect(client).not.toContain("RecruiterOnboarding");
    expect(recruiterOption).toContain("disabled");
    expect(recruiterOption).not.toContain("onClick");
    expect(recruiterOption).toContain(
      "Protected administrator invitation required"
    );
    expect(source("src/app/auth/onboarding/actions.ts")).not.toMatch(
      /\.from\(['\"](?:company|recruiter)['\"]\)/
    );
  });

  it("requires confirmation, exact local redirects, and token-hash templates", () => {
    const config = source("supabase/config.toml");
    const confirmationTemplate = source(
      "supabase/templates/confirmation.html"
    );
    const recoveryTemplate = source("supabase/templates/recovery.html");
    const resetPage = source("src/app/auth/reset-password/page.tsx");
    const forgotCopy = source("src/components/auth/ForgotPasswordForm.tsx");
    const verificationCopy = source(
      "src/components/auth/VerifyEmailContent.tsx"
    );

    expect(config).toMatch(/\[auth\.email\][\s\S]*enable_confirmations = true/);
    expect(config).toMatch(/\[auth\.email\][\s\S]*max_frequency = "60s"/);
    expect(config).toContain('site_url = "http://localhost:3000"');
    expect(config).toContain(
      '"http://localhost:3000/api/auth/callback"'
    );
    expect(config).toContain(
      '"http://localhost:3000/auth/onboarding"'
    );
    expect(config).toContain(
      '"http://localhost:3000/auth/reset-password"'
    );
    expect(config).toContain("[auth.email.template.confirmation]");
    expect(config).toContain(
      'content_path = "./supabase/templates/confirmation.html"'
    );
    expect(config).toContain("[auth.email.template.recovery]");
    expect(config).toContain(
      'content_path = "./supabase/templates/recovery.html"'
    );
    expect(confirmationTemplate).toContain("{{ .TokenHash }}");
    expect(confirmationTemplate).toContain("type=email");
    expect(confirmationTemplate).toContain("{{ .RedirectTo }}");
    expect(confirmationTemplate).not.toContain("{{ .ConfirmationURL }}");
    expect(recoveryTemplate).toContain("{{ .TokenHash }}");
    expect(recoveryTemplate).toContain("type=recovery");
    expect(recoveryTemplate).toContain("{{ .RedirectTo }}");
    expect(recoveryTemplate).not.toContain("{{ .ConfirmationURL }}");
    expect(config).not.toMatch(/additional_redirect_urls\s*=\s*\[[^\]]*\*/);
    expect(resetPage).toContain("if (!user || !isReset)");
    expect(forgotCopy).toContain("If an account exists");
    expect(verificationCopy).toContain(
      "If an account can be created for this address"
    );
  });
});
