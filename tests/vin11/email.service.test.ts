import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nodemailerMocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: nodemailerMocks.createTransport,
  },
}));

import {
  sendEmail,
  verifyEmailConfig,
} from "../../src/services/email.service";

describe("email service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GMAIL_USERNAME", "mailer@example.test");
    vi.stubEnv("GMAIL_APP_PASSWORD", "test-app-password");
    vi.stubEnv("NODE_ENV", "test");
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    nodemailerMocks.createTransport.mockReturnValue({
      sendMail: nodemailerMocks.sendMail,
      verify: nodemailerMocks.verify,
    });
    nodemailerMocks.sendMail.mockResolvedValue({ messageId: "message-123" });
    nodemailerMocks.verify.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uses secure Gmail SMTP settings and returns the message ID", async () => {
    const result = await sendEmail({
      to: "candidate@example.test",
      subject: "Application received",
      html: "<p>Your application was received.</p>",
    });

    expect(nodemailerMocks.createTransport).toHaveBeenCalledOnce();

    const transportOptions = nodemailerMocks.createTransport.mock.calls[0][0] as {
      tls?: { rejectUnauthorized?: boolean };
    };

    expect(transportOptions).toMatchObject({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: {
        user: "mailer@example.test",
        pass: "test-app-password",
      },
      connectionTimeout: 30_000,
      socketTimeout: 30_000,
      debug: false,
    });
    expect(transportOptions.tls?.rejectUnauthorized).not.toBe(false);
    expect(result).toEqual({ success: true, messageId: "message-123" });
  });

  it("joins array recipients and derives plain text from HTML", async () => {
    await sendEmail({
      to: ["candidate@example.test", "recruiter@example.test"],
      subject: "Status update",
      html: "<p>Hello <strong>team</strong></p>",
    });

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith({
      from: "AI Recruitment Platform <mailer@example.test>",
      to: "candidate@example.test, recruiter@example.test",
      subject: "Status update",
      html: "<p>Hello <strong>team</strong></p>",
      text: "Hello team",
    });
  });

  it("preserves explicitly provided plain text", async () => {
    await sendEmail({
      to: "candidate@example.test",
      subject: "Interview details",
      html: "<p>Interview details</p>",
      text: "Custom plain-text interview details",
    });

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Custom plain-text interview details",
      }),
    );
  });

  it("returns a controlled failure when sending fails", async () => {
    nodemailerMocks.sendMail.mockRejectedValueOnce(
      Object.assign(new Error("SMTP authentication failed"), { code: "EAUTH" }),
    );

    const result = await sendEmail({
      to: "candidate@example.test",
      subject: "Application received",
      html: "<p>Your application was received.</p>",
    });

    expect(result).toEqual({
      success: false,
      error: "Email delivery failed.",
    });
    expect(console.error).toHaveBeenCalledWith("Email delivery failed (EAUTH)");
  });

  it("does not construct a transporter when credentials are missing", async () => {
    vi.stubEnv("GMAIL_USERNAME", "");
    vi.stubEnv("GMAIL_APP_PASSWORD", "");

    const result = await sendEmail({
      to: "candidate@example.test",
      subject: "Application received",
      html: "<p>Your application was received.</p>",
    });

    expect(nodemailerMocks.createTransport).not.toHaveBeenCalled();
    expect(result).toEqual({
      success: false,
      error: "Email delivery failed.",
    });
    expect(console.error).toHaveBeenCalledWith("Email delivery failed");
  });

  it("verifies the configured transporter", async () => {
    await expect(verifyEmailConfig()).resolves.toEqual({ success: true });
    expect(nodemailerMocks.verify).toHaveBeenCalledOnce();
  });

  it("returns a controlled failure when transporter verification fails", async () => {
    nodemailerMocks.verify.mockRejectedValueOnce(
      new Error("SMTP verification failed"),
    );

    await expect(verifyEmailConfig()).resolves.toEqual({
      success: false,
      error: "Email configuration verification failed.",
    });
    expect(console.error).toHaveBeenCalledWith(
      "Email configuration verification failed",
    );
  });
});
