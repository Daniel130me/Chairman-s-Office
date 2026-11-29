import { withWorkflow } from 'workflow/next';
// The commit being built is baked into the client so an open app can tell when a
// newer deployment is live (see lib/app-version.mjs and /api/health).
const appVersion=process.env.VERCEL_GIT_COMMIT_SHA||'development';
export default withWorkflow({
  env:{NEXT_PUBLIC_APP_VERSION:appVersion},
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' }
    ] }, { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-store' }] }];
  }
});
