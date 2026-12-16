/**
 * Prints every HTTP route this API serves as JSON: [{ "method": "GET", "path": "/api/v1/jobs/:id" }].
 * The parent repo's CI compares this list with shared/contracts/openapi.yaml (OpenAPI drift check).
 * Boots the app without listening and without background jobs; no database or Redis is contacted.
 *
 *   npx ts-node --transpile-only scripts/dump-routes.ts routes.json   (or no argument to print to stdout)
 */
process.env.ENABLE_BACKGROUND_JOBS = 'false';
process.env.DATABASE_ISOLATION_REQUIRED = 'false';
// Placeholders for settings some modules read at import time. Nothing connects with them.
for (const name of ['DATABASE_URL', 'AUTH_DATABASE_URL', 'WORKER_DATABASE_URL']) {
  process.env[name] ||= 'postgresql://routes:routes@127.0.0.1:1/routes';
}
for (const name of ['JWT_SECRET', 'UNSUBSCRIBE_SECRET', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']) {
  process.env[name] ||= 'route-dump-placeholder';
}
process.env.REDIS_URL ||= 'redis://127.0.0.1:1';

async function main() {
  // Required after the environment above is in place.
  const { startFastify, registeredRoutes } = require('../src/index') as typeof import('../src/index');
  const app = await startFastify({ listen: false });
  const seen = new Set<string>();
  const routes = registeredRoutes
    .filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS')
    .map((r) => ({ method: r.method.toUpperCase(), path: r.url.length > 1 ? r.url.replace(/\/$/, '') : r.url }))
    .filter((r) => !seen.has(`${r.method} ${r.path}`) && seen.add(`${r.method} ${r.path}`))
    .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  const json = JSON.stringify(routes, null, 1) + '\n';
  // A file keeps the output clean of anything the server logs to stdout while booting.
  if (process.argv[2]) require('node:fs').writeFileSync(process.argv[2], json);
  else process.stdout.write(json);
  await app.close().catch(() => undefined);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
