import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output — a self-contained .next/standalone/ tree with only the
  // node_modules it needs, so the Docker image stays small.
  output: "standalone",
  // Don't advertise the framework in a response header.
  poweredByHeader: false,
  // puppeteer-core must not be bundled (PDF export, optional). unpdf loads
  // pdf.js lazily and pdfkit reads its font data from disk, so neither may
  // be rewritten by the bundler.
  serverExternalPackages: ["puppeteer-core", "unpdf", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/**/*": ["./node_modules/pdfkit/js/data/**/*"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns", "framer-motion"],
    // Keep rendered pages in the router cache during a session.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "api.dicebear.com" },
      { protocol: "https", hostname: "i.imgur.com" },
    ],
  },

  // A self-hosted install is private: keep every response out of search engines.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
    ]
  },
};

export default nextConfig;
