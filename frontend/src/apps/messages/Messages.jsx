import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { MessageCircle, Search, Plus } from 'lucide-react';
import { api, shortTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function Messages({ state, onBack, onOpen, onGroupOpen, onChange, notify }) {
  const [q, setQ] = useState(''),
    [starting, setStarting] = useState(false),
    [members, setMembers] = useState([]),
    [groupTitle, setGroupTitle] = useState(''),
    [first, setFirst] = useState(''),
    [busy, setBusy] = useState(false);
  // New message: pick one person. New group: 2 to 6 people and a first message.
  async function startGroup(e) {
    e.preventDefault();
    if (members.length < 2 || !first.trim() || busy) return;
    setBusy(true);
    try {
      const result = await api('/world-conversations', {
        method: 'POST',
        body: { title: groupTitle, participantIds: members, body: first }
      });
      setStarting(false);
      setMembers([]);
      setGroupTitle('');
      setFirst('');
      await onChange?.();
      onGroupOpen({ id: result.conversationId, title: groupTitle || 'Group' });
    } catch (err) {
      notify?.(err.message);
    } finally {
      setBusy(false);
    }
  }
  const sorted = state.contacts
    .map(c => ({
      ...c,
      last: state.messages
        .filter(m => m.contact_id === c.id && m.channel !== 'email')
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0],
    }))
    .filter(c => c.last)
    .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at))
    .filter(c => c.name.toLowerCase().includes(q.toLowerCase()));
  const groups = state.worldConversations || [];
  return (
    <>
      <AppHeader
        title="Messages"
        back={onBack}
        action={
          <button
            className="icon-circle"
            onClick={() => setStarting(!starting)}
            aria-label={starting ? 'Close new message' : 'New message or group'}
            aria-expanded={starting}
          >
            <Plus />
          </button>
        }
      />
      {starting && (
        <form className="form-card" aria-busy={busy} onSubmit={startGroup}>
          <h3>New message</h3>
          <label>
            Message one person
            <select value="" onChange={e => e.target.value && onOpen(state.contacts.find(c => c.id === e.target.value))}>
              <option value="">Choose someone</option>
              {state.contacts.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          <h3>Or start a group</h3>
          <label>
            People <small>(2 to 6)</small>
            <select multiple value={members} onChange={e => setMembers([...e.target.selectedOptions].map(o => o.value).slice(0, 6))}>
              {state.contacts.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Group name <small>(optional)</small>
            <input maxLength={140} value={groupTitle} onChange={e => setGroupTitle(e.target.value)} />
          </label>
          <label>
            First message
            <textarea value={first} onChange={e => setFirst(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || members.length < 2 || !first.trim()}>
            {busy ? 'Starting…' : 'Start group'}
          </button>
        </form>
      )}
      <div className="searchbox">
        <Search size={20} />
        <input placeholder="Search conversations" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="list-area">
        {sorted.map(c => (
          <button key={c.id} className="contact-row message-row" onClick={() => onOpen(c)}>
            <Avatar name={c.name} />
            <div className="row-copy">
              <div className="row-head">
                <strong>{c.name}</strong>
                <small>{shortTime(c.last.created_at)}</small>
              </div>
              <small className="ellipsis">{previewText(c.last.body)}</small>
            </div>
          </button>
        ))}
        {groups.length > 0 && <p className="section-label">Group conversations</p>}
        {groups.map(c => (
          <button key={c.id} className="contact-row message-row" onClick={() => onGroupOpen(c)}>
            <Avatar name={(c.participants || []).map(p => p.name).join(' · ') || c.title} />
            <div className="row-copy">
              <div className="row-head">
                <strong>{c.title}</strong>
                <small>{shortTime(c.last_message_at || c.created_at)}</small>
              </div>
              <small className="ellipsis">{previewText(c.last_message || c.matter_summary)}</small>
            </div>
          </button>
        ))}
        {!sorted.length && !groups.length && (
          <Empty
            title="Your inbox is quiet"
            icon={MessageCircle}
          />
        )}
      </div>
    </>
  );
}
