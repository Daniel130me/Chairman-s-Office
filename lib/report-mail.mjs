// World engine stage: every report an executive files also arrives in the Chairman's
// Mail inbox, as an email from its author, the way a real executive sends a report.
//
// The email is the report itself (already written in the author's voice), so this
// costs no AI. It is idempotent: messages.source_document_id links each email to
// its report, and a unique index stops a report being mailed twice.

import {sql, uid} from '../backend/src/db.mjs';

/** Reports mailed per pass, so a large backlog drains over a few passes. */
const REPORTS_PER_PASS = 25;
/** Reports older than this arrive already read: old news, not a flood of alerts. */
const UNREAD_WINDOW_DAYS = 7;
/** Only reports filed this recently ring the phone. */
const NOTIFY_WINDOW_MINUTES = 60;

/** Mails any reports not yet in the inbox. Returns how many were mailed. */
export async function processReportMail(userId) {
  const reports = await sql(
    `SELECT d.id, d.world_id, d.contact_id, d.title, d.body, d.created_at, c.name author, c.kind author_kind
     FROM documents d
     JOIN contacts c ON c.id=d.contact_id AND c.user_id=d.user_id
     WHERE d.user_id=$1 AND d.contact_id IS NOT NULL AND length(trim(coalesce(d.body,'')))>0
       AND d.written_at IS NOT NULL -- mailed once its author has written it up (lib/report-writing.mjs)
       AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.user_id=d.user_id AND m.source_document_id=d.id)
     ORDER BY d.created_at LIMIT $2`,
    [userId, REPORTS_PER_PASS]
  ).catch(error => {
    if (error.code === '42703') return []; // column not migrated yet
    throw error;
  });
  // Executives copy the Chief of Staff on reports to the Chairman, as in a real office:
  // she manages his desk. She is not copied on her own reports.
  const [chief] = reports.length
    ? await sql("SELECT id FROM contacts WHERE user_id=$1 AND kind='internal' AND title='Chief of Staff' ORDER BY created_at LIMIT 1", [userId])
    : [];
  let mailed = 0;
  for (const report of reports) {
    const cc = chief && report.author_kind === 'internal' && report.contact_id !== chief.id ? [chief.id] : [];
    const ageMs = Date.now() - new Date(report.created_at).getTime();
    const [inserted] = await sql(
      `INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,subject,body,created_at,read_at,source_document_id,cc_contact_ids,attachment_document_ids)
       VALUES($1,$2,$3,$4,'incoming','email',$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT DO NOTHING RETURNING id`,
      [uid(), userId, report.world_id, report.contact_id, report.title || 'Report', report.body, report.created_at,
        ageMs > UNREAD_WINDOW_DAYS * 86400e3 ? report.created_at : null, report.id, cc, [report.id]]
    );
    if (!inserted) continue;
    mailed++;
    if (ageMs <= NOTIFY_WINDOW_MINUTES * 60e3) {
      await sql('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)',
        [uid(), userId, report.world_id, 'mail-received', 'New mail · ' + report.author, report.title || 'Report']);
    }
  }
  return mailed;
}
