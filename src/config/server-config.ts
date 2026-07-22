import { RuntimeConfigValidator } from "./validation";

export interface ServerConfigInput {
  supabaseServiceRoleKey: string | undefined;
  gmailUsername: string | undefined;
  gmailAppPassword: string | undefined;
}

export interface ServerConfig {
  readonly supabaseServiceRoleKey: string;
  readonly gmailUsername: string;
  readonly gmailAppPassword: string;
}

export function createServerConfig(input: ServerConfigInput): ServerConfig {
  const validator = new RuntimeConfigValidator();
  const config: ServerConfig = {
    supabaseServiceRoleKey: validator.supabaseServerKey(
      "SUPABASE_SERVICE_ROLE_KEY",
      input.supabaseServiceRoleKey,
    ),
    gmailUsername: validator.email("GMAIL_USERNAME", input.gmailUsername),
    gmailAppPassword: validator.required(
      "GMAIL_APP_PASSWORD",
      input.gmailAppPassword,
    ),
  };

  validator.assertValid();
  return Object.freeze(config);
}
