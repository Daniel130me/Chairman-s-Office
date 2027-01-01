import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { Plus, Mail as MailIcon, Search, Paperclip } from 'lucide-react';
import { api, listTime, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { revealOnMount } from '../../ui/reveal.js';
export function MailApp({ state, onBack, onOpen, onChange, notify }) {
  const [folder, setFolder] = useState('inbox'),
    [compose, setCompose] = useState(false),
    // Nobody is chosen until he picks, so an email never goes to whoever happens to be first.
    [contactId, setContactId] = useState(''),
    [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [cc, setCc] = useState([]),
    [bcc, setBcc] = useState([]),
    [showCopies, setShowCopies] = useState(false),
    [attachments, setAttachments] = useState([]),
    [q, setQ] = useState(''),
    [busy, setBusy] = useState(false);
  // Selected options of a multi-select, as contact ids.
  const picked = e => [...e.target.selectedOptions].map(o => o.value);
  // People listed by name, as a phone's contact picker does.
  const sortedContacts = [...state.contacts].sort((a, b) => a.name.localeCompare(b.name));
  const others = sortedContacts.filter(c => c.id !== contactId);
  const emails = (state.messages || []).filter(m => m.channel === 'email');
  // One row per email, newest first, like any mail app; opening it shows the conversation.
  const people = new Map(state.contacts.map(c => [c.id, c]));
  const rows = emails
    // Sent shows each email once: the Cc and Bcc copies live in those people's threads.
    // Archive holds what he filed away; it leaves the Inbox.
    .filter(m =>
      folder === 'archive'
        ? m.archived_at && !m.copy_of_message_id
        : folder === 'inbox'
          ? m.direction === 'incoming' && !m.archived_at
          : m.direction === 'outgoing' && !m.copy_of_message_id
    )
    .map(m => ({ message: m, contact: people.get(m.contact_id) }))
    .filter(r => r.contact)
    // Search by person, subject or text, like any mail app.
    .filter(
      r =>
        !q.trim() ||
        [r.contact.name, r.message.subject, r.message.body].some(v =>
          String(v || '')
            .toLowerCase()
            .includes(q.trim().toLowerCase())
        )
    )
    .sort((a, b) => new Date(b.message.created_at) - new Date(a.message.created_at));
  async function send(e) {
    e.preventDefault();
    if (!contactId || !subject.trim() || !body.trim() || busy) return;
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
      setBody('');
      setSubject('');
      setCc([]);
      setBcc([]);
      setShowCopies(false);
      setAttachments([]);
      setCompose(false);
      await onChange();
      notify('Email sent.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader
        title="Mail"
        back={onBack}
        action={
          <button
            className="icon-circle"
            onClick={() => setCompose(!compose)}
            aria-label={compose ? 'Close new email' : 'Write an email'}
            aria-expanded={compose}
          >
            <Plus />
          </button>
        }
      />
      <div className="segments" role="tablist">
        {['inbox', 'sent', 'archive'].map(name => (
          <button
            key={name}
            role="tab"
            aria-selected={folder === name}
            className={folder === name ? 'active' : ''}
            onClick={() => setFolder(name)}
          >
            {name === 'inbox' ? 'Inbox' : name === 'sent' ? 'Sent' : 'Archive'}
          </button>
        ))}
      </div>
      {compose && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={send}>
          <h3>Compose email</h3>
          <label>
            To
            <select required value={contactId} onChange={e => setContactId(e.target.value)}>
              <option value="" disabled>
                Choose someone
              </option>
              {sortedContacts.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          {showCopies ? (
            <>
              <label>
                Cc <small>(copied openly; up to 5)</small>
                <select multiple value={cc} onChange={e => setCc(picked(e).slice(0, 5))}>
                  {others.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Bcc <small>(blind copy: others will not see it; up to 5)</small>
                <select
                  multiple
                  value={bcc}
                  onChange={e =>
                    setBcc(
                      picked(e)
                        .filter(id => !cc.includes(id))
                        .slice(0, 5)
                    )
                  }
                >
                  {others
                    .filter(c => !cc.includes(c.id))
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.title}
                      </option>
                    ))}
                </select>
              </label>
            </>
          ) : (
            <button type="button" className="link-btn" onClick={() => setShowCopies(true)}>
              Add Cc / Bcc
            </button>
          )}
          <label>
            Subject
            <input type="text" name="subject" autoComplete="off" required maxLength={180} value={subject} onChange={e => setSubject(e.target.value)} />
          </label>
          <label>
            Message
            <textarea required value={body} onChange={e => setBody(e.target.value)} />
          </label>
          {(state.documents || []).length > 0 && (
            <label>
              Attach documents <small>(up to 3)</small>
              <select multiple value={attachments} onChange={e => setAttachments(picked(e).slice(0, 3))}>
                {state.documents.map(d => (
                  <option key={d.id} value={d.id}>
                    {/* The date tells apart reports that share a title. */}
                    {d.title} · {shortDate(d.created_at)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="primary-btn" disabled={busy || !contactId}>
            {busy ? 'Sending…' : 'Send email'}
          </button>
        </form>
      )}
      <div className="searchbox">
        <Search size={20} />
        <input type="search" name="mail-search" autoComplete="off" enterKeyHint="search" aria-label="Search mail" placeholder="Search mail" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="list-area">
        {rows.map(({ message, contact }) => {
          const unread = message.direction === 'incoming' && !message.read_at;
          return (
            <button
              key={message.id}
              className="contact-row message-row mail-row"
              onClick={() => onOpen({ ...contact, mailSubject: message.subject || '' })}
            >
              <Avatar name={contact.name} />
              <div className="row-copy">
                <div className="row-head">
                  <strong>{contact.name}</strong>
                  <small>{listTime(message.created_at)}</small>
                </div>
                <small className={'ellipsis mail-subject' + (unread ? ' unread' : '')}>
                  {message.attachment_document_ids?.length > 0 && <Paperclip size={12} aria-label="Has attachments" />}{' '}
                  {message.subject || 'No subject'}
                </small>
                <small className="ellipsis">{previewText(message.body)}</small>
              </div>
              {unread && <span className="unread-dot" aria-label="Unread" />}
            </button>
          );
        })}
        {!rows.length && (
          <Empty
            title={
              q.trim()
                ? 'No matching mail'
                : folder === 'inbox'
                  ? 'No mail'
                  : folder === 'sent'
                    ? 'No sent mail'
                    : 'Nothing archived'
            }
            icon={MailIcon}
          />
        )}
      </div>
    </>
  );
}
