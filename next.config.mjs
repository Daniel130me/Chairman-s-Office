import { withWorkflow } from 'workflow/next';
// The commit being built is baked into the client so an open app can tell when a
// newer deployment is live (see lib/app-version.mjs and /api/health).
const appVersion=process.env.VERCEL_GIT_COMMIT_SHA||'development';
// When this build was made, in whole seconds: every deploy hands the background engine
// over to its own code (lib/engine-activation.mjs), so no change is left running on old
// code because a revision number was not raised by hand. Fits the integer column until 2038.
const engineBuildRevision=String(Math.floor(Date.now()/1000));
export default withWorkflow({
  env:{NEXT_PUBLIC_APP_VERSION:appVersion,ENGINE_BUILD_REVISION:engineBuildRevision},
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' }
    ] }, { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-store' }] }];
  }
});
