// The phone must never tell the player that their world is fictional or simulated.
// This guards every place the player reads text: the phone UI, page metadata, the
// offline page, the install manifest and push notifications.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFrontendSource} from './frontend-source.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const BANNED = /\b(fictional|fictitious|simulat(?:e|ed|es|ion|ions|ing))\b/i;
// Stored data values (for example origin === 'simulated') are not shown to the player.
const DATA_VALUE_COMPARISON = /[!=]==\s*'simulated'/g;

const playerFacingSources = {
  'phone UI (frontend/src)': readFrontendSource(),
  'page metadata (app/layout.jsx)': read('app/layout.jsx'),
  'offline page': read('public/offline.html'),
  'install manifest': read('public/manifest.webmanifest'),
  'push notification text': read('lib/event-notifications.mjs')
};

for (const [label, source] of Object.entries(playerFacingSources)) {
  test(`${label} never calls the world fictional or simulated`, () => {
    const visible = source.replace(DATA_VALUE_COMPARISON, '');
    const match = visible.match(BANNED);
    assert.equal(match, null, match ? `found "${match[0]}" near: ${visible.slice(Math.max(0, match.index - 60), match.index + 60)}` : '');
  });
}

// The companies, models and services behind the phone must never appear on a screen
// the player reads in play. Owner configuration lives in Settings and is exempt, as
// is code that never renders (imports, comments, console diagnostics).
// Call-failure and call-log wording is checked at runtime in vapi-client-errors and
// call-summary-rules tests, because those strings are built in lib/.
const PROVIDER_NAMES = /\b(vapi|groq|openai|deepgram|kokoro|elevenlabs|gemini|anthropic|claude|gpt-[\w.]+|llm|api usage|server configuration|notification service)\b/i;
const IN_PLAY_ROOTS = ['apps', 'shell', 'ui', 'auth'];
const OWNER_CONFIGURATION = /[\\/]apps[\\/]settings[\\/]/;

function inPlaySources() {
  const files = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(jsx?|mjs)$/.test(entry.name) && !OWNER_CONFIGURATION.test(path)) files.push(path);
    }
  };
  for (const root of IN_PLAY_ROOTS) walk(fileURLToPath(new URL('../frontend/src/' + root + '/', import.meta.url)));
  return files.sort();
}

/** Removes code the player never sees: comments, import lines and console diagnostics. */
const renderedOnly = source => source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/^import .*$/gm, '')
  .replace(/console\.(?:log|info|warn|error|debug)\([^)]*\)/g, '');

test('in-play screens never name the providers behind the phone', () => {
  for (const path of inPlaySources()) {
    const visible = renderedOnly(readFileSync(path, 'utf8'));
    const match = visible.match(PROVIDER_NAMES);
    assert.equal(match, null, match ? `${path}: found "${match[0]}" near: ${visible.slice(Math.max(0, match.index - 60), match.index + 60)}` : '');
  }
});

// Characters repeat the words their instructions use. The commercial deal prompts once
// said "simulated proposal", and Julian's contract reviews came back calling the deals
// simulations, so those instructions must not use the words either.
test('commercial deal instructions never call the deals fictional or simulated', () => {
  const match = read('lib/commercial-world.mjs').match(BANNED);
  assert.equal(match, null, match ? `found "${match[0]}" in lib/commercial-world.mjs` : '');
});

// Characters echo the words in their instructions, so no AI instruction on the server
// may call the world fictional or simulated. Allowed: the rules that forbid saying it,
// stored data values ('simulated' origin), source labels and the database schema.
test('server instructions never call the world fictional or simulated', () => {
  const dirs = ['lib', 'backend/src'];
  const allowed = [
    /never (?:mention|say|describe|suggest)[^'"`]*simulation/i, // the rule against saying it
    /^\s*\[\//,                                        // the patterns that scrub it (lib/human-voice.mjs)
    /'simulated'/,                                      // stored data value
    /fictional-seeded-baseline|fictional assignment/,   // psychology source labels (never shown)
    /^\s*(?:\/\/|\*|\/\*)/                              // comments
  ];
  const offenders = [];
  for (const dir of dirs) {
    for (const file of readdirSync(new URL('../' + dir, import.meta.url))) {
      if (!file.endsWith('.mjs') || /schema|migrate/.test(file)) continue;
      read(dir + '/' + file).split('\n').forEach((line, i) => {
        if (BANNED.test(line) && !allowed.some(a => a.test(line))) offenders.push(`${dir}/${file}:${i + 1}`);
      });
    }
  }
  assert.deepEqual(offenders, []);
});
