import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { Plus, Mail as MailIcon, Search, Paperclip, ChevronLeft, Send } from 'lucide-react';
import { api, listTime, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { ChipPicker, peopleOptions } from '../../ui/ChipPicker.jsx';
import { MAX_CC, MAX_BCC, MAX_ATTACHMENTS, threadSubject } from '../../../../lib/mail-recipients.mjs';

const FOLDERS = Object.freeze([
  { id: 'inbox', label: 'Inbox' },
  { id: 'sent', label: 'Sent' },
  { id: 'archive', label: 'Archive' }
]);

/** Whether an email belongs in a folder. Sent and Archive show each email once: Cc and Bcc copies live in those people's threads. */
function inFolder(m, folder) {
  if (folder === 'archive') return m.archived_at && !m.copy_of_message_id;
  if (folder === 'inbox') return m.direction === 'incoming' && !m.archived_at;
  return m.direction === 'outgoing' && !m.copy_of_message_id;
}

/**
 * One row per conversation, as a phone's mail app shows it: replies from the person
 * written to and from everyone openly copied share a row. The key is the subject
 * without Re:/Fwd: plus everyone openly on the email.
 */
export function conversationRows(emails, people, folder) {
  const groups = new Map();
  for (const m of emails) {
    if (!inFolder(m, folder) || !people.get(m.contact_id)) continue;
    const members = [m.contact_id, ...(m.cc_contact_ids || [])].sort().join(',');
    const key = threadSubject(m.subject) + '|' + members;
    const group = groups.get(key) || { key, messages: [] };
    group.messages.push(m);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(g => {
      g.messages.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const latest = g.messages[0];
      // Senders, newest first, each once.
      const names = [...new Set(g.messages.map(m => people.get(m.contact_id).name))];
      return {
        key: g.key,
        latest,
        contact: people.get(latest.contact_id),
        names,
        count: g.messages.length,
        unread: g.messages.some(m => m.direction === 'incoming' && !m.read_at),
        hasAttachment: g.messages.some(m => m.attachment_document_ids?.length > 0)
      };
    })
    .sort((a, b) => new Date(b.latest.created_at) - new Date(a.latest.created_at));
}

export function MailApp({ state, onBack, onOpen, onChange, notify }) {
  const [folder, setFolder] = useState('inbox'),
    [composing, setComposing] = useState(false),
    [q, setQ] = useState('');
  const people = new Map(state.contacts.map(c => [c.id, c]));
  const term = q.trim().toLowerCase();
  const rows = conversationRows((state.messages || []).filter(m => m.channel === 'email'), people, folder).filter(
    r => !term || [...r.names, r.latest.subject, r.latest.body].some(v => String(v || '').toLowerCase().includes(term))
  );
  if (composing) return <Compose state={state} onClose={() => setComposing(false)} onChange={onChange} notify={notify} />;
  return (
    <>
      <AppHeader
        title="Mail"
        back={onBack}
        action={
          <button className="icon-circle" onClick={() => setComposing(true)} aria-label="Write an email">
            <Plus />
          </button>
        }
      />
      <div className="segments" role="tablist">
        {FOLDERS.map(f => (
          <button
            key={f.id}
            role="tab"
            aria-selected={folder === f.id}
            className={folder === f.id ? 'active' : ''}
            onClick={() => setFolder(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="searchbox">
        <Search size={20} />
        <input
          type="search"
          name="mail-search"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Search mail"
          placeholder="Search mail"
          value={q}
          onChange={e => setQ(e.target.value)}
        />
      </div>
      <div className="list-area">
        {rows.map(r => (
          <button
            key={r.key}
            className="contact-row message-row mail-row"
            onClick={() => onOpen({ ...r.contact, mailSubject: r.latest.subject || '' })}
          >
            <Avatar name={r.contact.name} />
            <div className="row-copy">
              <div className="row-head">
                <strong className={'ellipsis' + (r.unread ? ' unread' : '')}>
                  {r.names.map(n => (r.names.length > 1 ? n.split(' ')[0] : n)).join(', ')}
                  {r.count > 1 && <span className="mail-count"> {r.count}</span>}
                </strong>
                <small>{listTime(r.latest.created_at)}</small>
              </div>
              <small className={'ellipsis mail-subject' + (r.unread ? ' unread' : '')}>
                {r.hasAttachment && <Paperclip size={12} aria-label="Has attachments" />} {r.latest.subject || 'No subject'}
              </small>
              <small className="ellipsis">{previewText(r.latest.body)}</small>
            </div>
            {r.unread && <span className="unread-dot" aria-label="Unread" />}
          </button>
        ))}
        {!rows.length && (
          <Empty
            title={term ? 'No matching mail' : folder === 'inbox' ? 'No mail' : folder === 'sent' ? 'No sent mail' : 'Nothing archived'}
            icon={MailIcon}
          />
        )}
      </div>
    </>
  );
}

/**
 * A new email, full screen as on a phone: To, Cc and Bcc as lines of chips, Subject,
 * the message, and attached documents. Nobody is chosen until he picks, so an email
 * never goes to whoever happens to be first in the list.
 */
function Compose({ state, onClose, onChange, notify }) {
  const [to, setTo] = useState([]),
    [cc, setCc] = useState([]),
    [bcc, setBcc] = useState([]),
    [showCopies, setShowCopies] = useState(false),
    [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [attachments, setAttachments] = useState([]),
    [busy, setBusy] = useState(false);
  const contactId = to[0] || '';
  const everyone = peopleOptions(state.contacts);
  // Someone appears on one line only: To beats Cc, Cc beats Bcc.
  const ccOptions = everyone.filter(o => o.id !== contactId);
  const bccOptions = ccOptions.filter(o => !cc.includes(o.id));
  const documents = [...(state.documents || [])]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(d => ({ id: d.id, label: d.title, sub: shortDate(d.created_at) }));
  const ready = contactId && subject.trim() && body.trim() && !busy;
  async function send(e) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      await api('/messages/' + contactId, {
        method: 'POST',
        body: {
          body,
          subject,
          channel: 'email',
          cc: cc.filter(id => id !== contactId),
          bcc: bcc.filter(id => id !== contactId && !cc.includes(id)),
          attachments
        }
      });
      await onChange();
      notify('Email sent.');
      onClose();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="compose-screen" aria-busy={busy} onSubmit={send}>
      <div className="compose-head">
        <button type="button" className="icon-circle" onClick={onClose} aria-label="Close without sending">
          <ChevronLeft />
        </button>
        <b>New email</b>
        <button type="submit" className="compose-send" disabled={!ready} aria-label="Send email">
          <Send size={20} />
        </button>
      </div>
      <div className="compose-body">
        {/* To: one person, picked like a contact; the chip shows who it is. */}
        <ChipPicker
          label="To"
          options={everyone}
          placeholder="Find someone"
          value={to}
          onChange={ids => {
            setTo(ids);
            setCc(c => c.filter(id => !ids.includes(id)));
            setBcc(b => b.filter(id => !ids.includes(id)));
          }}
          max={1}
        />
        {showCopies ? (
          <>
            <ChipPicker label="Cc" hint="copied openly" placeholder="Find someone" options={ccOptions} value={cc} onChange={ids => { setCc(ids); setBcc(b => b.filter(id => !ids.includes(id))); }} max={MAX_CC} />
            <ChipPicker label="Bcc" hint="others will not see it" placeholder="Find someone" options={bccOptions} value={bcc} onChange={setBcc} max={MAX_BCC} />
          </>
        ) : (
          <button type="button" className="link-btn" onClick={() => setShowCopies(true)}>
            Add Cc or Bcc
          </button>
        )}
        <input
          className="compose-line"
          type="text"
          name="subject"
          autoComplete="off"
          aria-label="Subject"
          placeholder="Subject"
          required
          maxLength={180}
          value={subject}
          onChange={e => setSubject(e.target.value)}
        />
        <textarea
          className="compose-message"
          aria-label="Message"
          placeholder="Write your email"
          required
          value={body}
          onChange={e => setBody(e.target.value)}
        />
        {documents.length > 0 && (
          <ChipPicker label="Attach documents" hint={'up to ' + MAX_ATTACHMENTS} placeholder="Find a document" options={documents} value={attachments} onChange={setAttachments} max={MAX_ATTACHMENTS} />
        )}
      </div>
    </form>
  );
}
