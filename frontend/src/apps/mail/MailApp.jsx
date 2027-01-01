import { useState } from "react";
import { previewText } from "../../rich-text.mjs";
import { Plus, Mail as MailIcon } from "lucide-react";
import { api, shortTime } from "../../api.js";
import { AppHeader } from "../../ui/AppHeader.jsx";
import { Avatar } from "../../ui/Avatar.jsx";
import { Empty } from "../../ui/Empty.jsx";
import { revealOnMount } from "../../ui/reveal.js";
export function MailApp({ state, onBack, onOpen, onChange, notify }) {
  const [folder, setFolder] = useState("inbox"),
    [compose, setCompose] = useState(false),
    [contactId, setContactId] = useState(state.contacts[0]?.id || ""),
    [subject, setSubject] = useState(""),
    [body, setBody] = useState(""),
    [cc, setCc] = useState([]),
    [bcc, setBcc] = useState([]),
    [showCopies, setShowCopies] = useState(false),
    [busy, setBusy] = useState(false);
  // Selected options of a multi-select, as contact ids.
  const picked = (e) => [...e.target.selectedOptions].map((o) => o.value);
  const others = state.contacts.filter((c) => c.id !== contactId);
  const emails = (state.messages || []).filter((m) => m.channel === "email");
  // One row per email, newest first, like any mail app; opening it shows the conversation.
  const people = new Map(state.contacts.map((c) => [c.id, c]));
  const rows = emails
    // Sent shows each email once: the Cc and Bcc copies live in those people's threads.
    .filter((m) =>
      folder === "inbox"
        ? m.direction === "incoming"
        : m.direction === "outgoing" && !m.copy_of_message_id,
    )
    .map((m) => ({ message: m, contact: people.get(m.contact_id) }))
    .filter((r) => r.contact)
    .sort(
      (a, b) => new Date(b.message.created_at) - new Date(a.message.created_at),
    );
  async function send(e) {
    e.preventDefault();
    if (!contactId || !subject.trim() || !body.trim() || busy) return;
    setBusy(true);
    try {
      await api("/messages/" + contactId, {
        method: "POST",
        body: {
          body,
          subject,
          channel: "email",
          cc: cc.filter((id) => id !== contactId),
          bcc: bcc.filter((id) => id !== contactId && !cc.includes(id)),
        },
      });
      setBody("");
      setSubject("");
      setCc([]);
      setBcc([]);
      setShowCopies(false);
      setCompose(false);
      await onChange();
      notify("Email sent.");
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
            aria-label={compose ? "Close new email" : "Write an email"}
            aria-expanded={compose}
          >
            <Plus />
          </button>
        }
      />
      <div className="segments" role="tablist">
        {["inbox", "sent"].map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={folder === name}
            className={folder === name ? "active" : ""}
            onClick={() => setFolder(name)}
          >
            {name === "inbox" ? "Inbox" : "Sent"}
          </button>
        ))}
      </div>
      {compose && (
        <form
          ref={revealOnMount}
          className="form-card"
          aria-busy={busy}
          onSubmit={send}
        >
          <h3>Compose email</h3>
          <label>
            To
            <select
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
            >
              {state.contacts.map((c) => (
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
                <select
                  multiple
                  value={cc}
                  onChange={(e) => setCc(picked(e).slice(0, 5))}
                >
                  {others.map((c) => (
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
                  onChange={(e) =>
                    setBcc(
                      picked(e)
                        .filter((id) => !cc.includes(id))
                        .slice(0, 5),
                    )
                  }
                >
                  {others
                    .filter((c) => !cc.includes(c.id))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.title}
                      </option>
                    ))}
                </select>
              </label>
            </>
          ) : (
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowCopies(true)}
            >
              Add Cc / Bcc
            </button>
          )}
          <label>
            Subject
            <input
              required
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>
          <label>
            Message
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="primary-btn"
            disabled={busy || !contactId}
          >
            {busy ? "Sending…" : "Send email"}
          </button>
        </form>
      )}
      <div className="list-area">
        {rows.map(({ message, contact }) => {
          const unread = message.direction === "incoming" && !message.read_at;
          return (
            <button
              key={message.id}
              className="contact-row message-row mail-row"
              onClick={() =>
                onOpen({ ...contact, mailSubject: message.subject || "" })
              }
            >
              <Avatar name={contact.name} />
              <div className="row-copy">
                <div className="row-head">
                  <strong>{contact.name}</strong>
                  <small>{shortTime(message.created_at)}</small>
                </div>
                <small
                  className={
                    "ellipsis mail-subject" + (unread ? " unread" : "")
                  }
                >
                  {message.subject || "No subject"}
                </small>
                <small className="ellipsis">{previewText(message.body)}</small>
              </div>
              {unread && <span className="unread-dot" aria-label="Unread" />}
            </button>
          );
        })}
        {!rows.length && (
          <Empty
            title={folder === "inbox" ? "No mail" : "No sent mail"}
            icon={MailIcon}
          />
        )}
      </div>
    </>
  );
}
