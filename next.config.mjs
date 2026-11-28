/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    // v1 links pointed at /week
    return [{ source: "/week", destination: "/plan", permanent: false }];
  },
};

export default nextConfig;
