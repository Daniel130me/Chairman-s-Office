import { useEffect, useRef, useState } from 'react';
import RichText from '../../RichText.jsx';
import { ChevronLeft, Send, PhoneCall } from 'lucide-react';
import { api, shortTime, withDayChips } from '../../api.js';
import { GroupAvatar } from '../../ui/Avatar.jsx';
import { statusWord } from '../../ui/format.js';
export function WorldConversation({ state, conversation, onBack, onSent, notify }) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    end = useRef();
  const messages = (state.worldConversationMessages || [])
    .filter(m => m.conversation_id === conversation.id)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy]);
  async function send(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    const value = text;
    setText('');
    setBusy(true);
    try {
      const r = await api('/world-conversations/' + conversation.id + '/message', {
        method: 'POST',
        body: { body: value },
      });
      await onSent();
    } catch (e) {
      setText(value);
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
        <GroupAvatar names={(conversation.participants || []).map(p => p.name)} size={38} />
        <div>
          <b>{conversation.title}</b>
          <small>{(conversation.participants || []).map(p => p.name).join(' · ')}</small>
        </div>
      </div>
      <div className="chat-history">
        {(state.colleagueCalls || [])
          .filter(c => c.conversation_id === conversation.id)
          .slice(0, 10)
          .map(c => (
            <div className="chat-date" key={c.id}>
              <PhoneCall size={14} /> {state.contacts.find(p => p.id === c.caller_id)?.name || 'Caller'} →{' '}
              {state.contacts.find(p => p.id === c.recipient_id)?.name || 'Recipient'} · {statusWord(c.status)} ·{' '}
              {shortTime(c.started_at)}
              <RichText text={c.reason} />
            </div>
          ))}
        {withDayChips(messages, m => m.created_at, m => (
          <div key={m.id} className={'bubble ' + (!m.sender_contact_id ? 'out' : 'in')}>
            {/* Like any group chat: others are named above their words; his own are not. */}
            {m.sender_contact_id && <b className="bubble-sender">{m.sender_name}</b>}
            <RichText text={m.body} />
            {m.audio_available && (
              <audio
                className="voice-playback"
                controls
                preload="none"
                src={'/api/colleague-audio/' + m.id + '/audio'}
              />
            )}
            <small>
              {m.channel === 'call-transcript'
                ? 'Call transcript · '
                : m.channel === 'colleague-voicemail'
                  ? 'Voicemail · '
                  : m.channel === 'missed-call'
                    ? 'Missed call · '
                    : ''}
              {shortTime(m.created_at)}
            </small>
          </div>
        )).map(e => (e.chip ? <div className="chat-date" key={e.key}>{e.chip}</div> : e.node))}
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
          aria-label="Message the group"
          placeholder="Message the group"
          value={text}
          onChange={e => setText(e.target.value)}
        />
        <button type="submit" aria-label="Send message" disabled={!text.trim() || busy}>
          <Send size={20} />
        </button>
      </form>
    </div>
  );
}
