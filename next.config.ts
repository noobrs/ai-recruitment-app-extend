import type { NextConfig } from "next";
import { createPublicConfig } from "./src/config/public-config";
import { createServerConfig } from "./src/config/server-config";

type ImageRemotePattern = NonNullable<
  NonNullable<NextConfig["images"]>["remotePatterns"]
>[number];

const publicConfig = createPublicConfig({
  nodeEnv: process.env.NODE_ENV,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  apiUrl: process.env.NEXT_PUBLIC_API_URL,
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});

createServerConfig({
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  gmailUsername: process.env.GMAIL_USERNAME,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
});

function getSupabaseImagePatterns(): ImageRemotePattern[] {
  const url = new URL(publicConfig.supabaseUrl);

  return [
    {
      protocol: url.protocol === "https:" ? "https" : "http",
      hostname: url.hostname,
      port: url.port,
      pathname: "/storage/v1/object/public/**",
    },
  ];
}

const nextConfig: NextConfig = {
  /* config options here */
  images: {
    remotePatterns: getSupabaseImagePatterns(),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb", // custom body size limit for server actions
    },
    globalNotFound: true,
  },
  rewrites: async () => {
    return [
      {
        // Forward /api/py/* to FastAPI (which also uses /api/py/* internally)
        source: "/api/py/:path*",
        destination: `${publicConfig.apiOrigin}/api/py/:path*`,
      },
      {
        source: "/docs",
        destination: `${publicConfig.apiOrigin}/api/py/docs`,
      },
      {
        source: "/openapi.json",
        destination: `${publicConfig.apiOrigin}/api/py/openapi.json`,
      },
    ];
  },
};

export default nextConfig;
