import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {productionOrigin, requestEngineHandover} from '../lib/engine-handover.mjs';

test('the production address comes from the app setting, then Vercel', () => {
  assert.equal(productionOrigin({APP_ORIGIN: 'https://office.example.com/'}), 'https://office.example.com');
  assert.equal(productionOrigin({APP_ORIGIN: 'not a url', VERCEL_PROJECT_PRODUCTION_URL: 'app.vercel.app'}), 'https://app.vercel.app');
  assert.equal(productionOrigin({}), null);
});

test('no secret or address means no call, and a failure never throws', async () => {
  assert.deepEqual(await requestEngineHandover({APP_ORIGIN: 'https://x.example.com', CRON_SECRET: 'short'}), {checked: false});
  const result = await requestEngineHandover({APP_ORIGIN: 'https://127.0.0.1:9', CRON_SECRET: 'x'.repeat(40)});
  assert.equal(result.checked, false);
});

test('each round asks the newest deploy to take over', () => {
  const engine = readFileSync(new URL('../lib/world-engine.mjs', import.meta.url), 'utf8');
  assert.match(engine, /await tick\(interval\);\n  \/\/ If a newer deploy[^\n]*\n  await requestEngineHandover\(\);/);
});
