import type { NextConfig } from "next";
const backend = process.env.BACKEND_URL || "http://127.0.0.1:3000";
const nextConfig: NextConfig = { async rewrites() { return [
 { source: "/auth/:path*", destination: backend + "/auth/:path*" },
 { source: "/keys/:path*", destination: backend + "/keys/:path*" },
 { source: "/dashboard/summary", destination: backend + "/dashboard/summary" },
 { source: "/docs/endpoints", destination: backend + "/docs/endpoints" },
 { source: "/owner/:path*", destination: backend + "/owner/:path*" },
 { source: "/api/:path*", destination: backend + "/api/:path*" },
 { source: "/health", destination: backend + "/health" }
]; } };
export default nextConfig;
