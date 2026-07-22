import { vi } from "vitest";

process.env.NEXT_PUBLIC_SITE_URL = "https://app.example.test";
process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  "sb_publishable_vin13_test_only";
process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_vin13_test_only";
process.env.GMAIL_USERNAME = "mailer@example.test";
process.env.GMAIL_APP_PASSWORD = "test-app-password";

vi.mock("server-only", () => ({}));
