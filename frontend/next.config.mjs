/** @type {import('next').NextConfig} */
// The browser calls /proxy/*; Next.js forwards it to the patient service.
// PATIENT_SERVICE_URL is read at build time.
const BACKEND = process.env.PATIENT_SERVICE_URL || 'http://127.0.0.1:8081';

const nextConfig = {
  async rewrites() {
    return [{ source: '/proxy/:path*', destination: `${BACKEND}/:path*` }];
  },
};

export default nextConfig;
