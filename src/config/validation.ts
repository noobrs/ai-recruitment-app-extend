export type RuntimeEnvironment = string | undefined;

export interface RuntimeConfigIssue {
  name: string;
  reason: string;
}

export class RuntimeConfigError extends Error {
  readonly issues: readonly RuntimeConfigIssue[];

  constructor(issues: RuntimeConfigIssue[]) {
    super(
      `Invalid runtime configuration: ${issues
        .map(({ name, reason }) => `${name} ${reason}`)
        .join("; ")}`,
    );
    this.name = "RuntimeConfigError";
    this.issues = Object.freeze([...issues]);
  }
}

function looksLikePlaceholder(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return (
    normalized.includes("<") ||
    normalized.includes(">") ||
    /^\$\{[^}]+\}$/.test(normalized) ||
    /(^|[/:._-])(change|replace|your|insert|enter)([-_ ]|$)/.test(
      normalized,
    ) ||
    /(^|[/:._-])(placeholder|todo|tbd)([/:._-]|$)/.test(normalized)
  );
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, "");

  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.startsWith("127.") ||
    normalized === "[::1]" ||
    normalized === "::1" ||
    /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(normalized)
  );
}

function getSupabaseJwtRole(value: string): string | undefined {
  const segments = value.split(".");

  if (
    segments.length !== 3 ||
    segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment)) ||
    segments[2].length < 16
  ) {
    return undefined;
  }

  try {
    const decode = (segment: string) => {
      const base64 = segment
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(segment.length / 4) * 4, "=");

      return JSON.parse(atob(base64)) as Record<string, unknown>;
    };
    const header = decode(segments[0]);
    const payload = decode(segments[1]);

    // This validates legacy Supabase API-key shape and privilege only. The
    // project validates authenticity when the key is used against Supabase.
    if (
      header.alg !== "HS256" ||
      header.typ !== "JWT" ||
      payload.iss !== "supabase"
    ) {
      return undefined;
    }

    return typeof payload.role === "string" ? payload.role : undefined;
  } catch {
    return undefined;
  }
}

export class RuntimeConfigValidator {
  private readonly issues: RuntimeConfigIssue[] = [];

  required(name: string, rawValue: string | undefined): string {
    const value = rawValue?.trim() ?? "";

    if (!value) {
      this.issues.push({ name, reason: "must be set" });
      return "";
    }

    if (looksLikePlaceholder(value)) {
      this.issues.push({ name, reason: "must not contain a placeholder value" });
      return "";
    }

    return value;
  }

  addIssue(name: string, reason: string): void {
    this.issues.push({ name, reason });
  }

  email(name: string, rawValue: string | undefined): string {
    const value = this.required(name, rawValue);

    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      this.issues.push({ name, reason: "must be a valid email address" });
      return "";
    }

    return value;
  }

  supabasePublicKey(name: string, rawValue: string | undefined): string {
    const value = this.required(name, rawValue);

    if (!value) {
      return "";
    }

    if (
      /^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(value) ||
      getSupabaseJwtRole(value) === "anon"
    ) {
      return value;
    }

    this.issues.push({
      name,
      reason: "must be a Supabase publishable or anon key, never a secret or service-role key",
    });
    return "";
  }

  supabaseServerKey(name: string, rawValue: string | undefined): string {
    const value = this.required(name, rawValue);

    if (!value) {
      return "";
    }

    if (
      /^sb_secret_[A-Za-z0-9_-]{8,}$/.test(value) ||
      getSupabaseJwtRole(value) === "service_role"
    ) {
      return value;
    }

    this.issues.push({
      name,
      reason: "must be a Supabase secret or service-role key",
    });
    return "";
  }

  origin(
    name: string,
    rawValue: string | undefined,
    environment: RuntimeEnvironment,
  ): string {
    const value = this.required(name, rawValue);

    if (!value) {
      return "";
    }

    let url: URL;
    try {
      url = new URL(value);
    } catch {
      this.issues.push({ name, reason: "must be a valid absolute URL" });
      return "";
    }

    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.pathname !== "/" && url.pathname !== "")
    ) {
      this.issues.push({
        name,
        reason: "must contain only an origin without credentials, path, query, or fragment",
      });
    }

    const isDevelopment = environment === "development";
    const isLoopback = isLoopbackHostname(url.hostname);

    if (isLoopback && !isDevelopment) {
      this.issues.push({
        name,
        reason: "may use a loopback host only when NODE_ENV is development",
      });
    }

    if (url.protocol !== "https:") {
      if (!(isDevelopment && isLoopback && url.protocol === "http:")) {
        this.issues.push({
          name,
          reason: "must use HTTPS except for an HTTP loopback origin in development",
        });
      }
    }

    return url.origin;
  }

  assertValid(): void {
    if (this.issues.length > 0) {
      throw new RuntimeConfigError(this.issues);
    }
  }
}
