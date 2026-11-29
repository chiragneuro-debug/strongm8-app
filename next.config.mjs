/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The release this bundle was built from; compared with /api/version
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
  // Don't reuse a page the phone showed earlier: Plan and Today must reflect
  // what was just logged (the default keeps them for 30 seconds).
  experimental: { staleTimes: { dynamic: 0 } },
  async redirects() {
    // v1 links pointed at /week
    return [{ source: "/week", destination: "/plan", permanent: false }];
  },
};

export default nextConfig;
