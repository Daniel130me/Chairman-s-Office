// World engine stage: the author of each report writes it up properly.
//
// Code gathers the facts for a report (lib/economy.mjs executeBusinessTasks) so
// nothing can be invented; this stage has the author turn those facts into the memo
// they would actually send the Chairman, in their own voice. The finished text
// replaces the fact sheet in Files and in the email that delivers it.
// If writing keeps failing, the fact sheet stands, so a report is never held forever.

import {sql} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';
import {worldPresentMoment} from './present-moment.mjs';
import {withDirectAiScope} from './autonomous-ai-budget.mjs';
import {HUMAN_VOICE_RULES,keepInWorld} from './human-voice.mjs';

/** Reports written per pass, so a backlog spreads over a few passes. */
const REPORTS_PER_PASS = 4;
/** Tries before the fact sheet is accepted as the report. */
export const MAX_WRITE_ATTEMPTS = 3;
/** Longest memo kept. */
const MAX_REPORT_LENGTH = 4000;

const WRITING_RULES = [
  'You are writing an internal report to the Chairman of your company group, as yourself.',
  'Use only the facts in the fact sheet. Never invent figures, people, events or completed actions. If something is not on record, say so plainly.',
  'Open with the bottom line in one or two sentences. Then the few points that matter, with figures written the way a finance person writes them (USD 25,555.55; USD 200.5 million).',
  'End with what he should watch or decide, and sign off with your first name.',
  'Plain text, short paragraphs, 120 to 300 words. No headings like "What you asked for", no restating the brief, no mention of databases, records systems or how the report was produced.',
  HUMAN_VOICE_RULES
].join(' ');

/** Validates the memo; null makes ask() try the next provider. */
export function cleanReport(raw) {
  const text = String(raw || '').replace(/\r/g, '').trim();
  if (text.length < 120) return null;
  if (/what you asked for|fact sheet|database|as an ai/i.test(text)) return null;
  return keepInWorld(text).slice(0, MAX_REPORT_LENGTH);
}

/** Writes up pending reports. Returns how many were written. */
export async function processReportWriting(userId) {
  const pending = await sql(
    `SELECT d.id, d.title, d.kind, d.body, c.name, c.title role, c.temperament
     FROM documents d JOIN contacts c ON c.id=d.contact_id AND c.user_id=d.user_id
     WHERE d.user_id=$1 AND d.written_at IS NULL AND length(trim(coalesce(d.body,'')))>0
     ORDER BY d.created_at DESC LIMIT $2`,
    [userId, REPORTS_PER_PASS]
  ).catch(error => {
    if (error.code === '42703') return []; // columns not migrated yet
    throw error;
  });
  let written = 0;
  for (const doc of pending) {
    // Count the attempt first, so a crash mid-write still moves towards the fallback.
    const [claim] = await sql(
      'UPDATE documents SET write_attempts=write_attempts+1 WHERE id=$1 AND user_id=$2 AND written_at IS NULL RETURNING write_attempts',
      [doc.id, userId]
    );
    if (!claim) continue;
    const writtenOn = await worldPresentMoment(userId);
    const memo = await withDirectAiScope(userId, () => ask(
      'You are ' + doc.name + ', ' + doc.role + '. Temperament: ' + (doc.temperament || 'professional') + '. ' + WRITING_RULES,
      'Written on: ' + writtenOn + '\nReport title: ' + doc.title + '\nFact sheet:\n' + doc.body,
      {fallback: null, validate: cleanReport}
    ), {background: true}).catch(() => null);
    if (memo) {
      await sql('UPDATE documents SET body=$3, written_at=now() WHERE id=$1 AND user_id=$2', [doc.id, userId, memo]);
      // The email that carries this report shows the finished memo too.
      await sql('UPDATE messages SET body=$3 WHERE source_document_id=$1 AND user_id=$2', [doc.id, userId, memo]);
      written++;
    } else if (claim.write_attempts >= MAX_WRITE_ATTEMPTS) {
      await sql('UPDATE documents SET written_at=now() WHERE id=$1 AND user_id=$2', [doc.id, userId]);
    }
  }
  return written;
}
