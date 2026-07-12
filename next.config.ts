import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseImagePatterns: Array<{
  protocol: "http" | "https";
  hostname: string;
  port: string;
  pathname: string;
}> = [];

if (supabaseUrl) {
  const parsedSupabaseUrl = new URL(supabaseUrl);
  const protocol = parsedSupabaseUrl.protocol.slice(0, -1);

  if (protocol !== "http" && protocol !== "https") {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL must use the http or https protocol.",
    );
  }

  supabaseImagePatterns.push({
    protocol,
    hostname: parsedSupabaseUrl.hostname,
    port: parsedSupabaseUrl.port,
    pathname: "/storage/v1/object/public/**",
  });
}

const nextConfig: NextConfig = {
  /* config options here */
  images: {
    remotePatterns: supabaseImagePatterns,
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
