import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: authMocks.createClient,
}));

import { GET } from "../../src/app/api/auth/confirm/route";

describe("auth confirmation redirects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.verifyOtp.mockResolvedValue({ error: null });
    authMocks.createClient.mockResolvedValue({
      auth: {
        verifyOtp: authMocks.verifyOtp,
      },
    });
  });

  it("redirects a successful confirmation to the validated site origin", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=signup&next=%2Fjobseeker%2Fdashboard%3Fwelcome%3D1",
    );

    const response = await GET(request);
    const location = response.headers.get("location");

    expect(location).not.toBeNull();
    const redirect = new URL(location ?? "https://app.example.test");
    expect(redirect.origin).toBe("https://app.example.test");
    expect(redirect.pathname).toBe("/jobseeker/dashboard");
    expect(redirect.searchParams.get("welcome")).toBe("1");
    expect(redirect.searchParams.has("token_hash")).toBe(false);
  });

  it("rejects an external next URL", async () => {
    const request = new NextRequest(
      "https://untrusted.example.test/api/auth/confirm?token_hash=synthetic-token&type=signup&next=https%3A%2F%2Fevil.example.test%2Fcapture",
    );

    const response = await GET(request);
    const location = response.headers.get("location");

    expect(location).toBe("https://app.example.test/");
  });
});
