import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { Plus, Mail as MailIcon } from 'lucide-react';
import { api, shortTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function MailApp({ state, onBack, onOpen, onChange, notify }) {
  const [folder, setFolder] = useState('inbox'),
    [compose, setCompose] = useState(false),
    [contactId, setContactId] = useState(state.contacts[0]?.id || ''),
    [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [busy, setBusy] = useState(false);
  const emails = (state.messages || []).filter(m => m.channel === 'email');
  const rows = state.contacts
    .map(c => {
      const all = emails.filter(m => m.contact_id === c.id);
      const visible = all.filter(m =>
        folder === 'inbox' ? m.direction === 'incoming' : m.direction === 'outgoing',
      );
      return {
        ...c,
        last: visible.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0],
        unread: all.filter(m => m.direction === 'incoming' && !m.read_at).length,
      };
    })
    .filter(c => c.last)
    .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
  async function send(e) {
    e.preventDefault();
    if (!contactId || !subject.trim() || !body.trim() || busy) return;
    setBusy(true);
    try {
      await api('/messages/' + contactId, { method: 'POST', body: { body, subject, channel: 'email' } });
      setBody('');
      setSubject('');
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
        subtitle="Internal business correspondence"
        action={
          <button className="icon-circle" onClick={() => setCompose(!compose)}>
            <Plus />
          </button>
        }
      />
      <div className="chips">
        <Primary secondary={folder !== 'inbox'} onClick={() => setFolder('inbox')}>
          Inbox
        </Primary>
        <Primary secondary={folder !== 'sent'} onClick={() => setFolder('sent')}>
          Sent
        </Primary>
      </div>
      {compose && (
        <form className="form-card" aria-busy={busy} onSubmit={send}>
          <h3>Compose email</h3>
          <label>
            To
            <select value={contactId} onChange={e => setContactId(e.target.value)}>
              {state.contacts.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Subject
            <input required maxLength={180} value={subject} onChange={e => setSubject(e.target.value)} />
          </label>
          <label>
            Message
            <textarea required value={body} onChange={e => setBody(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !contactId}>
            {busy ? 'Sending…' : 'Send email'}
          </button>
        </form>
      )}
      <div className="list-area">
        <p className="section-label">{folder === 'inbox' ? 'INBOX' : 'SENT ITEMS'}</p>
        {rows.map(c => (
          <button key={c.id} className="contact-row message-row" onClick={() => onOpen(c)}>
            <Avatar name={c.name} />
            <div className="row-copy">
              <div className="row-head">
                <strong>{c.name}</strong>
                <small>{shortTime(c.last.created_at)}</small>
              </div>
              <small className="ellipsis">
                {c.last.subject || 'Business correspondence'} · {previewText(c.last.body)}
              </small>
            </div>
            {c.unread > 0 && <span className="unread-count">{c.unread}</span>}
          </button>
        ))}
        {!rows.length && (
          <Empty
            title={folder === 'inbox' ? 'No email received yet' : 'No sent email yet'}
            description="Use Compose to start a persistent business email conversation."
            icon={MailIcon}
          />
        )}
      </div>
      <div className="info-note">
        These are persistent in-world business emails. They do not send messages to external email addresses.
      </div>
    </>
  );
}
