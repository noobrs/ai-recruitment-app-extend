import "server-only";

import { createServerConfig } from "./server-config";

export const serverConfig = createServerConfig({
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  gmailUsername: process.env.GMAIL_USERNAME,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
});
