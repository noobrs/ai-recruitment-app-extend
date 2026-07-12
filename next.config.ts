import type { NextConfig } from "next";

type ImageRemotePattern = NonNullable<
  NonNullable<NextConfig["images"]>["remotePatterns"]
>[number];

function getSupabaseImagePatterns(): ImageRemotePattern[] {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!rawUrl) return [];

  try {
    const url = new URL(rawUrl);
    const protocol = url.protocol === "https:"
      ? "https"
      : url.protocol === "http:"
        ? "http"
        : null;

    if (!protocol) return [];

    return [
      {
        protocol,
        hostname: url.hostname,
        port: url.port,
        pathname: "/storage/v1/object/public/**",
      },
    ];
  } catch {
    return [];
  }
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
        destination:
          process.env.NODE_ENV === "development"
            ? "http://127.0.0.1:8000/api/py/:path*"
            : "/api/",
      },
      {
        source: "/docs",
        destination:
          process.env.NODE_ENV === "development"
            ? "http://127.0.0.1:8000/api/py/docs"
            : "/api/py/docs",
      },
      {
        source: "/openapi.json",
        destination:
          process.env.NODE_ENV === "development"
            ? "http://127.0.0.1:8000/api/py/openapi.json"
            : "/api/py/openapi.json",
      },
    ];
  },
};

export default nextConfig;
