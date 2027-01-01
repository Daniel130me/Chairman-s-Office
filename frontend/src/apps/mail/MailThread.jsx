import { useEffect, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import { ChevronLeft, Send, Forward, Archive, Paperclip } from 'lucide-react';
import { api, listTime, shortDate, shortTime } from '../../api.js';
import { ChipPicker, peopleOptions } from '../../ui/ChipPicker.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { recipientLine, forwardSubject, forwardBody, threadSubject, MAX_CC } from '../../../../lib/mail-recipients.mjs';
export function MailThread({ state, contact, onBack, onChange, notify, onOpenDocument }) {
  const documents = new Map((state.documents || []).map(d => [d.id, d]));
  const people = new Map(state.contacts.map(c => [c.id, c.name]));
  const names = ids => (ids || []).map(id => people.get(id)).filter(Boolean);
  const byId = new Map((state.messages || []).map(m => [m.id, m]));
  // Who an email went to, as a mail client shows it. You sent it, so you see your own Bcc.
  const header = m => {
    if (m.direction === 'incoming') return recipientLine({ toName: 'You', ccNames: names(m.cc_contact_ids) });
    const original = m.copy_of_message_id ? byId.get(m.copy_of_message_id) : m;
    return recipientLine({
      toName: people.get(original?.contact_id || m.contact_id) || contact.name,
      ccNames: names(m.cc_contact_ids),
      bccNames: names(m.bcc_contact_ids)
    });
  };
  const sameSubject = m => contact.mailSubject === undefined || threadSubject(m.subject) === threadSubject(contact.mailSubject);
  const allEmails = (state.messages || []).filter(m => m.channel === 'email');
  // Opened from an email: just that subject's thread. From a contact card: everything with them.
  const own = allEmails.filter(m => m.contact_id === contact.id && sameSubject(m));
  // One shared conversation, as a mail app shows it: replies from people on Cc (and from
  // the main recipient, when this was opened from a Cc copy) sit in the same thread.
  // Bcc stays private: a blind copy's reply remains in that person's own thread.
  const inConversation = new Set([contact.id]);
  if (contact.mailSubject !== undefined) {
    for (const m of own) {
      if (m.mail_role === 'bcc') continue; // a blind copy never joins the others' thread
      (m.cc_contact_ids || []).forEach(id => inConversation.add(id));
      const original = m.copy_of_message_id ? byId.get(m.copy_of_message_id) : null;
      if (original && (original.cc_contact_ids || []).includes(contact.id)) inConversation.add(original.contact_id);
    }
  }
  const emails = allEmails
    .filter(m => inConversation.has(m.contact_id) && sameSubject(m))
    // His own email appears once: drop the Cc/Bcc copies when the original is shown.
    .filter(m => !(m.direction === 'outgoing' && m.copy_of_message_id && inConversation.has(byId.get(m.copy_of_message_id)?.contact_id)))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const [subject, setSubject] = useState(emails.at(-1)?.subject || 'Business correspondence'),
    [body, setBody] = useState(''),
    [replyAll, setReplyAll] = useState(true),
    [forwarding, setForwarding] = useState(null),
    [forwardTo, setForwardTo] = useState(''),
    [forwardCc, setForwardCc] = useState([]),
    [forwardNote, setForwardNote] = useState(''),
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
  // Reply all keeps everyone openly copied on the latest email; Bcc is never carried over.
  const latest = emails.at(-1);
  // A reply to a blind copy goes to that person alone, so the others never learn of it.
  const blindCopy = own.some(m => m.mail_role === 'bcc');
  const replyAllIds = blindCopy ? [] : (latest?.cc_contact_ids || []).filter(id => id !== contact.id);
  // Everyone else in the shared conversation stays copied, whoever wrote last.
  for (const id of inConversation) if (id !== contact.id && !replyAllIds.includes(id)) replyAllIds.push(id);
  if (!blindCopy && latest?.direction === 'outgoing' && latest.copy_of_message_id) {
    const original = byId.get(latest.copy_of_message_id);
    if (original && original.contact_id !== contact.id && !replyAllIds.includes(original.contact_id))
      replyAllIds.push(original.contact_id);
  }
  // Archive files the emails shown here away from the Inbox, as any mail app does.
  async function archive() {
    try {
      await api('/mail-archive', { method: 'POST', body: { ids: emails.map(m => m.id), archived: true } });
      await onChange();
      notify('Conversation archived.');
      onBack();
    } catch (e) {
      notify(e.message);
    }
  }
  // Forward one email to someone else, with a note, the way any mail client does.
  async function forward(e) {
    e.preventDefault();
    if (!forwarding || !forwardTo || busy) return;
    setBusy(true);
    try {
      const from = forwarding.direction === 'outgoing' ? 'You' : people.get(forwarding.contact_id) || contact.name;
      await api('/messages/' + forwardTo, {
        method: 'POST',
        body: {
          channel: 'email',
          subject: forwardSubject(forwarding.subject),
          body: forwardBody({
            note: forwardNote,
            fromName: from,
            sentAt: shortDate(forwarding.created_at) + ', ' + shortTime(forwarding.created_at),
            subject: forwarding.subject,
            body: forwarding.body
          }),
          cc: forwardCc.filter(id => id !== forwardTo)
        }
      });
      setForwarding(null);
      setForwardNote('');
      setForwardCc([]);
      await onChange();
      notify('Email forwarded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function send(e) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await api('/messages/' + contact.id, {
        method: 'POST',
        body: {
          body,
          subject,
          channel: 'email',
          cc: replyAll ? replyAllIds : []
        }
      });
      setBody('');
      await onChange();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  // Everyone on the conversation besides him, for the header line.
  const others = names([...inConversation]);
  const title = contact.mailSubject !== undefined ? contact.mailSubject || 'No subject' : 'All email with ' + contact.name;
  const sender = m => (m.direction === 'outgoing' ? 'You' : people.get(m.contact_id) || contact.name);
  return (
    <div className="chat-app mail-reader">
      <div className="conversation-head">
        <button className="icon-circle" onClick={onBack} aria-label="Back">
          <ChevronLeft />
        </button>
        <div>
          <b className="mail-reader-title">{title}</b>
          <small className="ellipsis">{others.join(', ')}</small>
        </div>
        <button className="icon-circle" onClick={archive} aria-label="Archive this conversation">
          <Archive size={18} />
        </button>
      </div>
      <div className="chat-history mail-history">
        {/* Each email as a card, as a phone's mail app reads a conversation. */}
        {emails.map(m => (
          <article key={m.id} className={'mail-card' + (m.direction === 'outgoing' ? ' mine' : '')}>
            <header className="mail-card-head">
              <Avatar name={m.direction === 'outgoing' ? 'You' : sender(m)} size={36} />
              <div className="mail-card-from">
                <b>{sender(m)}</b>
                {header(m) && <small>{header(m)}</small>}
              </div>
              <div className="mail-card-meta">
                <time dateTime={m.created_at}>{listTime(m.created_at)}</time>
                <button
                  type="button"
                  className="icon-circle small"
                  aria-label="Forward this email"
                  onClick={() => {
                    setForwarding(m);
                    setForwardTo(''); // he chooses who it goes to
                    setForwardCc([]);
                  }}
                >
                  <Forward size={18} />
                </button>
              </div>
            </header>
            <RichText text={m.body} />
            {(m.attachment_document_ids || []).some(id => documents.get(id)) && (
              <div className="mail-attachments">
                {(m.attachment_document_ids || []).map(id =>
                  documents.get(id) ? (
                    <button key={id} type="button" className="attachment-chip" onClick={() => onOpenDocument?.(documents.get(id))}>
                      <Paperclip size={15} aria-hidden="true" /> <span className="ellipsis">{documents.get(id).title}</span>
                    </button>
                  ) : null
                )}
              </div>
            )}
          </article>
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
      {forwarding && (
        <div className="sheet-scrim" onClick={e => e.target === e.currentTarget && !busy && setForwarding(null)}>
          <form className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="forward-title" aria-busy={busy} onSubmit={forward}>
            <span className="sheet-handle" aria-hidden="true" />
            <h3 id="forward-title" className="ellipsis">
              Forward: {forwarding.subject || 'No subject'}
            </h3>
            <ChipPicker
              label="To"
              placeholder="Find someone"
              options={peopleOptions(state.contacts.filter(c => c.id !== contact.id))}
              value={forwardTo ? [forwardTo] : []}
              onChange={ids => {
                setForwardTo(ids.at(-1) || '');
                setForwardCc(c => c.filter(id => !ids.includes(id)));
              }}
              max={1}
            />
            {forwardTo && (
              <ChipPicker
                label="Cc"
                hint="optional"
                placeholder="Find someone"
                options={peopleOptions(state.contacts.filter(c => c.id !== forwardTo))}
                value={forwardCc}
                onChange={setForwardCc}
                max={MAX_CC}
              />
            )}
            <label>
              Your note
              <textarea
                value={forwardNote}
                onChange={e => setForwardNote(e.target.value)}
                placeholder="e.g. Daniel, please look into this and get back to me."
              />
            </label>
            <div className="sheet-actions">
              <button type="button" className="form-secondary" disabled={busy} onClick={() => setForwarding(null)}>
                Cancel
              </button>
              <button type="submit" className="primary-btn" disabled={busy || !forwardTo}>
                {busy ? 'Sending…' : 'Forward'}
              </button>
            </div>
          </form>
        </div>
      )}
      <form className="chat-compose mail-compose" onSubmit={send}>
        {replyAllIds.length > 0 && (
          <button
            type="button"
            className={'reply-all-chip' + (replyAll ? ' on' : '')}
            aria-pressed={replyAll}
            onClick={() => setReplyAll(!replyAll)}
          >
            {replyAll ? 'Reply all · ' + names(replyAllIds).map(n => n.split(' ')[0]).join(', ') : 'Reply to ' + contact.name.split(' ')[0] + ' only'}
          </button>
        )}
        <div className="mail-compose-row">
          <textarea
            aria-label="Email reply"
            placeholder={'Reply to ' + contact.name.split(' ')[0]}
            rows={1}
            value={body}
            onChange={e => setBody(e.target.value)}
          />
          <button type="submit" aria-label="Send email reply" disabled={!body.trim() || busy}>
            <Send size={20} />
          </button>
        </div>
      </form>
    </div>
  );
}
