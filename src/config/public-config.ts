import {
  RuntimeConfigValidator,
  type RuntimeEnvironment,
} from "./validation";

export interface PublicConfigInput {
  nodeEnv: RuntimeEnvironment;
  siteUrl: string | undefined;
  apiUrl: string | undefined;
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
}

export interface PublicConfig {
  readonly siteOrigin: string;
  readonly apiOrigin: string;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
}

export function createPublicConfig(input: PublicConfigInput): PublicConfig {
  const validator = new RuntimeConfigValidator();
  const siteOrigin = validator.origin(
    "NEXT_PUBLIC_SITE_URL",
    input.siteUrl,
    input.nodeEnv,
  );
  const apiOrigin = validator.origin(
    "NEXT_PUBLIC_API_URL",
    input.apiUrl,
    input.nodeEnv,
  );

  if (siteOrigin && apiOrigin && siteOrigin === apiOrigin) {
    validator.addIssue(
      "NEXT_PUBLIC_API_URL",
      "must differ from NEXT_PUBLIC_SITE_URL to prevent a recursive API rewrite",
    );
  }

  const config: PublicConfig = {
    siteOrigin,
    apiOrigin,
    supabaseUrl: validator.origin(
      "NEXT_PUBLIC_SUPABASE_URL",
      input.supabaseUrl,
      input.nodeEnv,
    ),
    supabaseAnonKey: validator.supabasePublicKey(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      input.supabaseAnonKey,
    ),
  };

  validator.assertValid();
  return Object.freeze(config);
}
