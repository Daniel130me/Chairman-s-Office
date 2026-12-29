import { useEffect, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import { ChevronLeft, Send } from 'lucide-react';
import { api, shortDate, shortTime } from '../../api.js';
import { Avatar } from '../../ui/Avatar.jsx';
export function MailThread({ state, contact, onBack, onChange, notify }) {
  const emails = (state.messages || [])
    .filter(m => m.contact_id === contact.id && m.channel === 'email')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const [subject, setSubject] = useState(emails.at(-1)?.subject || 'Business correspondence'),
    [body, setBody] = useState(''),
    [busy, setBusy] = useState(false),
    end = useRef();
  useEffect(() => {
    api('/mail/' + contact.id + '/read', { method: 'POST', body: {} })
      .then(onChange)
      .catch(() => {});
  }, [contact.id]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [emails.length, busy]);
  async function send(e) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await api('/messages/' + contact.id, { method: 'POST', body: { body, subject, channel: 'email' } });
      setBody('');
      await onChange();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="chat-app">
      <div className="conversation-head">
        <button className="icon-circle" onClick={onBack} aria-label="Back">
          <ChevronLeft />
        </button>
        <Avatar name={contact.name} size={38} />
        <div>
          <b>{contact.name}</b>
          <small>
            {contact.title} · {contact.company}
          </small>
        </div>
      </div>
      <div className="chat-history">
        <div className="chat-date">Business email · {contact.name}</div>
        {emails.map(m => (
          <div key={m.id} className={'bubble ' + (m.direction === 'outgoing' ? 'out' : 'in')}>
            <b>{m.direction === 'outgoing' ? 'You' : contact.name}</b>
            <h4>{m.subject || 'No subject'}</h4>
            <RichText text={m.body} />
            <small>
              {shortDate(m.created_at)} · {shortTime(m.created_at)}
            </small>
          </div>
        ))}
        {busy && (
          <div className="typing">
            <i />
            <i />
            <i />
          </div>
        )}
        <div ref={end} />
      </div>
      <form className="chat-compose" onSubmit={send}>
        <input
          aria-label="Email reply"
          placeholder="Write an email reply"
          value={body}
          onChange={e => setBody(e.target.value)}
        />
        <button type="submit" aria-label="Send email reply" disabled={!body.trim() || busy}>
          <Send size={20} />
        </button>
      </form>
    </div>
  );
}
