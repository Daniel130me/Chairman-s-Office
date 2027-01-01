import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cleanRecipients, addressedByName, replyAllCc, mailNote, recipientLine, MAX_CC} from '../lib/mail-recipients.mjs';

const amara = {id: 'a', name: 'Amara Okafor'}, daniel = {id: 'd', name: 'Daniel Mercer'}, grace = {id: 'g', name: 'Grace Okafor'}, nadia = {id: 'n', name: 'Nadia Mensah'};

test('Cc and Bcc lists are cleaned: known people, no repeats, not the To person, not on both', () => {
  assert.deepEqual(cleanRecipients({to: 'a', cc: ['d', 'd', 'a', 'x'], bcc: ['d', 'g']}, ['a', 'd', 'g']), {cc: ['d'], bcc: ['g']});
  assert.throws(() => cleanRecipients({to: 'a', cc: ['1', '2', '3', '4', '5', '6']}, ['a', '1', '2', '3', '4', '5', '6']), new RegExp('up to ' + MAX_CC));
});

test('a copied person is asked to reply only when the email speaks to them by name', () => {
  const everyone = [amara, daniel, grace];
  assert.ok(addressedByName('Daniel, can you check the Q4 figures?', daniel, everyone));
  assert.ok(addressedByName('Please see below, Daniel Mercer.', daniel, everyone));
  assert.ok(!addressedByName('Sharing the plan for information.', daniel, everyone));
  // Two Okafors, but first names differ, so "Grace" is clear.
  assert.ok(addressedByName('Grace, please confirm headcount.', grace, everyone));
  // A shared first name is not enough.
  assert.ok(!addressedByName('Amara, thoughts?', amara, [amara, {id: 'o', name: 'Amara Okonkwo'}]));
});

test('replies go to everyone openly copied, never Bcc; notes and header lines read like mail', () => {
  assert.deepEqual(replyAllCc({replierId: 'd', toId: 'a', ccIds: ['d', 'g']}), ['a', 'g']);
  assert.match(mailNote({role: 'to', ccNames: ['Daniel Mercer']}), /copied \(Cc\) to: Daniel Mercer\. Reply to all/);
  assert.equal(mailNote({role: 'to', ccNames: []}), '');
  assert.match(mailNote({role: 'cc', toName: 'Amara Okafor', ccNames: ['Grace Okafor']}), /You were copied \(Cc\) on the Chairman's email to Amara Okafor\. Also copied: Grace Okafor\./);
  assert.equal(recipientLine({toName: 'Amara Okafor', ccNames: ['Daniel Mercer'], bccNames: [nadia.name]}), 'To: Amara Okafor · Cc: Daniel Mercer · Bcc: Nadia Mensah');
});

test('copies are wired in: saved per person, only addressed Cc copies wait for a reply', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(world.includes("const expectsReply=role==='cc'&&addressedByName(body,person,onEmail);"));
  assert.ok(world.includes('cc_contact_ids) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)'));
  assert.ok(readFileSync('lib/late-replies.mjs', 'utf8').includes("AND m.reply_expected"));
});

test('a forward reads like a forwarded email', async () => {
  const {forwardSubject, forwardBody} = await import('../lib/mail-recipients.mjs');
  assert.equal(forwardSubject('Re: Fwd: Q4 figures'), 'Fwd: Q4 figures');
  assert.equal(forwardSubject(''), 'Fwd: No subject');
  assert.equal(forwardBody({note: 'Daniel, please handle.', fromName: 'Grace Okafor', sentAt: '1 Jan 2027, 09:00', subject: 'Payroll', body: 'Nine staff.'}),
    'Daniel, please handle.\n\n---------- Forwarded message ----------\nFrom: Grace Okafor\nDate: 1 Jan 2027, 09:00\nSubject: Payroll\n\nNine staff.');
});

test('emails group into threads by subject, ignoring Re: and Fwd:', async () => {
  const {threadSubject} = await import('../lib/mail-recipients.mjs');
  assert.equal(threadSubject('Re: RE: Q4 Figures'), 'q4 figures');
  assert.equal(threadSubject('Fwd: q4 figures '), 'q4 figures');
  assert.notEqual(threadSubject('Payroll'), threadSubject('Q4 figures'));
});

test('attached documents reach the recipient as title and opening, capped', async () => {
  const {attachmentNote, ATTACHMENT_PROMPT_CHARS, MAX_ATTACHMENTS} = await import('../lib/mail-recipients.mjs');
  assert.equal(attachmentNote([]), '');
  const note = attachmentNote([{title: 'Q4 review', body: 'Sales   rose.\nCosts fell.'}]);
  assert.equal(note, ' Attached to the email (you have read these): "Q4 review": Sales rose. Costs fell..');
  const long = attachmentNote([{title: 'A', body: 'x'.repeat(5000)}]);
  assert.ok(long.length < ATTACHMENT_PROMPT_CHARS + 100);
  assert.equal(attachmentNote(Array.from({length: 5}, (_, i) => ({title: 'D' + i, body: 'b'}))).split('"D').length - 1, MAX_ATTACHMENTS);
});

test('executives copy the Chief of Staff on reports and attach the report; archive and attachments are routed', () => {
  const mail = readFileSync('lib/report-mail.mjs', 'utf8');
  assert.ok(mail.includes("report.author_kind === 'internal' && report.contact_id !== chief.id ? [chief.id] : []"));
  assert.ok(mail.includes('report.id, cc, [report.id]]'));
  const routes = readFileSync('lib/routes.mjs', 'utf8');
  assert.ok(routes.includes("resource==='mail-archive'"));
  assert.ok(routes.includes('attachments:Array.isArray(body.attachments)'));
  assert.ok(readFileSync('lib/migrate.mjs', 'utf8').includes('attachment_document_ids uuid[]'));
});
