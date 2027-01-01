import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { Phone, MessageCircle, Headphones, Mail } from 'lucide-react';
import { shortDate } from '../../api.js';
import { PerformanceCard } from '../employees/PerformanceCard.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
import { scoreWord, standingChange, relationshipLabel, STANDING_WORDS, LEVEL_WORDS, MOOD_WORDS } from '../../ui/format.js';

/** What the contact card says about how a person stands with the Chairman (stored as 0-100). */
const STANDING_ROWS = [
  ['Trust', 'trust', STANDING_WORDS],
  ['Respect', 'respect', STANDING_WORDS],
  ['Loyalty', 'loyalty', STANDING_WORDS],
  ['Reputation', 'reputation', STANDING_WORDS],
  ['Ambition', 'ambition', LEVEL_WORDS],
];
/** Standing changes shown on the card, most recent first. */
const RECENT_CHANGES = 3;
export function ContactView({ c, state, onBack, onCall, onMessage, onEmail, onVoice }) {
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
          <small>Call</small>
        </button>
        <button onClick={onMessage}>
          <span>
            <MessageCircle />
          </span>
          <small>Message</small>
        </button>
        <button onClick={onEmail}>
          <span>
            <Mail />
          </span>
          <small>Email</small>
        </button>
        <button onClick={() => setEdit(!edit)}>
          <span>
            <Headphones />
          </span>
          <small>Voice</small>
        </button>
      </div>
      <div className="detail-section">
        <h3>Where you stand</h3>
        <div className="fact-row">
          <span>Relationship</span>
          <b>{relationshipLabel(c)}</b>
        </div>
        {STANDING_ROWS.map(([label, key, words]) => (
          <div className="fact-row" key={key}>
            <span>{label}</span>
            <b>{scoreWord(c[key], words)}</b>
          </div>
        ))}
        {c.mood_frustration != null && (
          <div className="fact-row">
            <span>Mood</span>
            <b>{scoreWord(c.mood_frustration, MOOD_WORDS)}</b>
          </div>
        )}
        {c.mood_stress != null && (
          <div className="fact-row">
            <span>Pressure</span>
            <b>{scoreWord(c.mood_stress, LEVEL_WORDS)}</b>
          </div>
        )}
        <div className="fact-row">
          <span>Last contact</span>
          <b>{shortDate(c.chairman_last_contact_at) || 'Not yet'}</b>
        </div>
      </div>
      <StandingReasons c={c} />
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

/** Why the figures above are where they are: the live causes and the latest changes. */
function StandingReasons({ c }) {
  const causes = Array.isArray(c.mood_causes) ? c.mood_causes : [];
  // The server sends each person's latest changes (backend/src/world.mjs, CONTACT_STANDING_SQL).
  const changes = (Array.isArray(c.standing_changes) ? c.standing_changes : [])
    .map(r => ({ ...r, line: standingChange(r.before_state, r.after_state) }))
    .filter(r => r.line)
    .slice(0, RECENT_CHANGES);
  if (!causes.length && !changes.length) return null;
  return (
    <div className="detail-section">
      <h3>Recent changes</h3>
      {changes.map(r => (
        <div className="fact-row" key={r.id}>
          <span>
            {r.reason}
            {r.at ? ' · ' + shortDate(r.at) : ''}
          </span>
          <b>{r.line}</b>
        </div>
      ))}
      {causes.length > 0 && (
        <p className="subtle">On their mind: {causes.join('; ')}.</p>
      )}
    </div>
  );
}
