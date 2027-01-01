import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { Mail, MessageCircle } from 'lucide-react';
import { api, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { documentKindLabel } from './kind-label.js';
import { forwardSubject, forwardBody } from '../../../../lib/mail-recipients.mjs';

// One document, with its author, and the two things a Chairman does with a report:
// send it to someone, or ask its author about it.
export function Document({ d, state, onBack, onMessage, notify }) {
  const author = state?.contacts.find(c => c.id === d.contact_id);
  const [sending, setSending] = useState(false),
    [to, setTo] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!to || busy) return;
    setBusy(true);
    try {
      await api('/messages/' + to, {
        method: 'POST',
        body: {
          channel: 'email',
          subject: forwardSubject(d.title),
          body: forwardBody({
            note,
            fromName: author?.name || 'The Chairman’s Office',
            sentAt: shortDate(d.created_at),
            subject: d.title,
            body: d.body
          })
        }
      });
      setSending(false);
      setNote('');
      notify?.('Document sent by email.');
    } catch (err) {
      notify?.(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Document" back={onBack} compact />
      <div className="document-paper selectable">
        <div className="paper-heading">
          CHAIRMAN'S OFFICE <small>CONFIDENTIAL</small>
        </div>
        <h2>{d.title}</h2>
        <div className="document-meta">
          {[
            author ? 'By ' + author.name + (author.title ? ', ' + author.title : '') : null,
            documentKindLabel(d.kind),
            shortDate(d.created_at)
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
        <RichText text={d.body} className="document-rich-text" structured />
        <div className="document-foot">PRIVATE EXECUTIVE DOCUMENT · CONFIDENTIAL</div>
      </div>
      {state && (
        <div className="content-section">
          <div className="contact-shortcuts">
            {author && onMessage && (
              // Opens the author's chat with the report already named, so the question
              // reads as being about this document rather than out of nowhere.
              <button onClick={() => onMessage({ ...author, draftText: 'About your report "' + d.title + '": ' })}>
                <span>
                  <MessageCircle />
                </span>
                <small>Ask {author.name.split(' ')[0]}</small>
              </button>
            )}
            <button onClick={() => setSending(!sending)}>
              <span>
                <Mail />
              </span>
              <small>Email it</small>
            </button>
          </div>
          {sending && (
            <form className="form-card" aria-busy={busy} onSubmit={send}>
              <h3>Email this document</h3>
              <label>
                To
                <select required value={to} onChange={e => setTo(e.target.value)}>
                  <option value="">Choose someone</option>
                  {state.contacts.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Your note
                <textarea
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="e.g. Please review and send me your view by Friday."
                />
              </label>
              <button type="submit" className="primary-btn" disabled={busy || !to}>
                {busy ? 'Sending…' : 'Send'}
              </button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
