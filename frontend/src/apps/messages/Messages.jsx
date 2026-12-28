import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { MessageCircle, Search } from 'lucide-react';
import { shortTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function Messages({ state, onBack, onOpen, onGroupOpen }) {
  const [q, setQ] = useState('');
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
      <AppHeader title="Messages" back={onBack} subtitle="Private conversations" />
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
        {groups.length > 0 && <p className="section-label">INTERNAL BUSINESS CONVERSATIONS</p>}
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
            description="Your team's messages will show here."
            icon={MessageCircle}
          />
        )}
      </div>
    </>
  );
}
