import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { MessageCircle, Search, Plus } from 'lucide-react';
import { api, listTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar, GroupAvatar } from '../../ui/Avatar.jsx';
import { ChipPicker, peopleOptions } from '../../ui/ChipPicker.jsx';
import { GROUP_MIN, GROUP_MAX } from '../../../../lib/world-conversation-rules.mjs';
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
    .filter(c => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const term = q.trim().toLowerCase();
  // The latest message in each group, to show who said it ("Nadia: ...").
  const lastInGroup = new Map();
  for (const m of state.worldConversationMessages || []) {
    const seen = lastInGroup.get(m.conversation_id);
    if (!seen || new Date(m.created_at) > new Date(seen.created_at)) lastInGroup.set(m.conversation_id, m);
  }
  const groups = (state.worldConversations || []).filter(
    c => !term || [c.title, ...(c.participants || []).map(p => p.name)].some(v => String(v || '').toLowerCase().includes(term))
  );
  // One list, newest first, as a phone's Messages app: people and groups side by side.
  const rows = [
    ...sorted.map(c => ({ kind: 'person', at: c.last.created_at, c })),
    ...groups.map(c => ({ kind: 'group', at: c.last_message_at || c.created_at, c }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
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
          {/* One person opens their chat at once; two or more make a group. */}
          <ChipPicker
            label="To"
            hint={'one person, or ' + GROUP_MIN + ' to ' + GROUP_MAX + ' for a group'}
            options={peopleOptions(state.contacts)}
            value={members}
            onChange={setMembers}
            max={GROUP_MAX}
          />
          {members.length === 1 && (
            <button type="button" className="primary-btn" onClick={() => onOpen(state.contacts.find(c => c.id === members[0]))}>
              Message {state.contacts.find(c => c.id === members[0])?.name.split(' ')[0]}
            </button>
          )}
          {members.length >= GROUP_MIN && (
            <>
              <label>
                Group name <small>(optional)</small>
                <input type="text" name="group-name" autoComplete="off" maxLength={140} value={groupTitle} onChange={e => setGroupTitle(e.target.value)} />
              </label>
              <label>
                First message
                <textarea value={first} onChange={e => setFirst(e.target.value)} />
              </label>
              <button type="submit" className="primary-btn" disabled={busy || !first.trim()}>
                {busy ? 'Starting…' : 'Start group'}
              </button>
            </>
          )}
        </form>
      )}
      <div className="searchbox">
        <Search size={20} />
        <input type="search" name="message-search" autoComplete="off" enterKeyHint="search" aria-label="Search conversations" placeholder="Search conversations" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="list-area">
        {rows.map(({ kind, c }) => {
          if (kind === 'person')
            return (
              <button key={'p' + c.id} className="contact-row message-row" onClick={() => onOpen(c)}>
                <Avatar name={c.name} />
                <div className="row-copy">
                  <div className="row-head">
                    <strong>{c.name}</strong>
                    <small>{listTime(c.last.created_at)}</small>
                  </div>
                  <small className="ellipsis">
                    {c.last.direction === 'outgoing' && 'You: '}
                    {previewText(c.last.body)}
                  </small>
                </div>
              </button>
            );
          const last = lastInGroup.get(c.id);
          const who = last ? (last.sender_contact_id ? String(last.sender_name || '').split(' ')[0] : 'You') : '';
          return (
            <button key={'g' + c.id} className="contact-row message-row" onClick={() => onGroupOpen(c)}>
              <GroupAvatar names={(c.participants || []).map(p => p.name)} />
              <div className="row-copy">
                <div className="row-head">
                  <strong className="ellipsis">
                    {c.title} <span className="mail-count">{(c.participants || []).length + 1}</span>
                  </strong>
                  <small>{listTime(c.last_message_at || c.created_at)}</small>
                </div>
                <small className="ellipsis">
                  {who && who + ': '}
                  {previewText(last?.body || c.last_message || c.matter_summary)}
                </small>
              </div>
            </button>
          );
        })}
        {!rows.length && (
          <Empty
            title="Your inbox is quiet"
            icon={MessageCircle}
          />
        )}
      </div>
    </>
  );
}
