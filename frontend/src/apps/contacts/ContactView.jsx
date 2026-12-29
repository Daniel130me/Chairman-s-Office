import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { Phone, MessageCircle, Headphones } from 'lucide-react';
import { shortDate } from '../../api.js';
import { PerformanceCard } from '../employees/PerformanceCard.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
import { scoreWord, STANDING_WORDS, LEVEL_WORDS } from '../../ui/format.js';

/** What the contact card says about how a person stands with the Chairman (stored as 0-100). */
const STANDING_ROWS = [
  ['Trust', 'trust', STANDING_WORDS],
  ['Respect', 'respect', STANDING_WORDS],
  ['Loyalty', 'loyalty', STANDING_WORDS],
  ['Reputation', 'reputation', STANDING_WORDS],
  ['Ambition', 'ambition', LEVEL_WORDS],
];
export function ContactView({ c, state, onBack, onCall, onMessage, onVoice }) {
  const [edit, setEdit] = useState(false),
    [voice, setVoice] = useState(c.voice_id || ''),
    [assistant, setAssistant] = useState(c.vapi_assistant_id || '');
  if (!c) return <Empty title="Contact unavailable" />;
  return (
    <>
      <AppHeader title="Contact" back={onBack} compact />
      <div className="contact-profile">
        <Avatar name={c.name} size={116} />
        <h2>{c.name}</h2>
        <p>{c.title}</p>
        <span>{c.company}</span>
      </div>
      <div className="contact-shortcuts">
        <button onClick={() => onCall(c)}>
          <span>
            <Phone />
          </span>
          Call
        </button>
        <button onClick={onMessage}>
          <span>
            <MessageCircle />
          </span>
          Message
        </button>
        <button onClick={() => setEdit(!edit)}>
          <span>
            <Headphones />
          </span>
          Voice
        </button>
      </div>
      <div className="detail-section">
        <h3>Where you stand</h3>
        <div className="fact-row">
          <span>Relationship</span>
          <b>{c.relationship}</b>
        </div>
        {STANDING_ROWS.map(([label, key, words]) => (
          <div className="fact-row" key={key}>
            <span>{label}</span>
            <b>{scoreWord(c[key], words)}</b>
          </div>
        ))}
        <div className="fact-row">
          <span>Last contact</span>
          <b>{shortDate(c.last_contact_at) || 'Not yet'}</b>
        </div>
      </div>
      <div className="detail-section">
        <h3>What drives them</h3>
        <RichText text={c.agenda} />
        <p className="subtle">{c.temperament}</p>
        {Array.isArray(c.expertise) && <p className="subtle">Expertise: {c.expertise.join(' · ')}</p>}
      </div>
      <div className="content-section">
        <h3>Performance</h3>
        <PerformanceCard p={(state?.characterPerformance || []).find(p => p.id === c.id)} />
      </div>
      {edit && (
        <div className="detail-section">
          <h3>Personal voice identity</h3>
          <label>
            Call assistant ID
            <input
              value={assistant}
              onChange={e => setAssistant(e.target.value)}
              placeholder="Optional assistant ID"
            />
          </label>
          <label>
            Voice ID
            <input value={voice} onChange={e => setVoice(e.target.value)} placeholder="Optional voice ID" />
          </label>
          <Primary onClick={() => onVoice({ voiceId: voice, vapiAssistantId: assistant })}>
            Save voice identity
          </Primary>
        </div>
      )}
    </>
  );
}
