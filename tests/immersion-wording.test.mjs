// The phone must never tell the player that their world is fictional or simulated.
// This guards every place the player reads text: the phone UI, page metadata, the
// offline page, the install manifest and push notifications.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
