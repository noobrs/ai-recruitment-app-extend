import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: authMocks.createClient,
}));

import { GET } from "../../src/app/api/auth/confirm/route";

describe("auth confirmation redirects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.verifyOtp.mockResolvedValue({ error: null });
    authMocks.updateUser.mockResolvedValue({ error: null });
    authMocks.createClient.mockResolvedValue({
      auth: {
        verifyOtp: authMocks.verifyOtp,
        updateUser: authMocks.updateUser,
      },
    });
  });

  it("redirects a successful confirmation to the validated site origin", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=email&next=%2Fjobseeker%2Fdashboard%3Fwelcome%3D1",
    );

    const response = await GET(request);
    const location = response.headers.get("location");

    expect(location).not.toBeNull();
    const redirect = new URL(location ?? "https://app.example.test");
    expect(redirect.origin).toBe("https://app.example.test");
    expect(redirect.pathname).toBe("/jobseeker/dashboard");
    expect(redirect.searchParams.get("welcome")).toBe("1");
    expect(redirect.searchParams.has("token_hash")).toBe(false);
    expect(authMocks.updateUser).not.toHaveBeenCalled();
  });

  it("rejects an external next URL", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=email&next=https%3A%2F%2Fevil.example.test%2Fcapture",
    );

    const response = await GET(request);
    const location = response.headers.get("location");

    expect(location).toBe("https://app.example.test/");
  });

  it("enters reset mode only after a recovery token is verified", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=recovery&next=https%3A%2F%2Fapp.example.test%2Fauth%2Freset-password",
    );

    const response = await GET(request);

    expect(authMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: "synthetic-token",
      type: "recovery",
    });
    expect(authMocks.updateUser).toHaveBeenCalledWith({
      data: { reset_password: true },
    });
    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/reset-password",
    );
  });

  it("does not mutate a signed-in user when recovery verification fails", async () => {
    authMocks.verifyOtp.mockResolvedValue({
      error: new Error("expired recovery token"),
    });
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=invalid-token&type=recovery&next=%2Fauth%2Freset-password",
    );

    const response = await GET(request);

    expect(authMocks.updateUser).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/verify/error",
    );
  });

  it("returns a stable error redirect when verification throws", async () => {
    authMocks.verifyOtp.mockRejectedValue(
      new Error("sensitive provider failure"),
    );
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=email&next=%2Fauth%2Fonboarding",
    );

    const response = await GET(request);

    expect(authMocks.updateUser).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/verify/error",
    );
  });

  it("rejects unsupported token types before Supabase I/O", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=invite&next=%2Fauth%2Fonboarding",
    );

    const response = await GET(request);

    expect(authMocks.createClient).not.toHaveBeenCalled();
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
    expect(authMocks.updateUser).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/verify/error",
    );
  });

  it("fails closed when reset-mode metadata cannot be stored", async () => {
    authMocks.updateUser.mockResolvedValue({
      error: new Error("metadata update failed"),
    });
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=recovery&next=%2Fauth%2Freset-password",
    );

    const response = await GET(request);

    expect(response.headers.get("location")).toBe(
      "https://app.example.test/auth/verify/error",
    );
  });
});
