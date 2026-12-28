import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { previewText } from '../../rich-text.mjs';
import { Phone, MessageCircle, ChevronRight, Headphones } from 'lucide-react';
import { shortDate } from '../../api.js';
import { PerformanceCard } from '../employees/PerformanceCard.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function ContactView({ c, state, onBack, onCall, onMessage, onVoice, onOpenGroup }) {
  const [edit, setEdit] = useState(false),
    [voice, setVoice] = useState(c.voice_id || ''),
    [assistant, setAssistant] = useState(c.vapi_assistant_id || '');
  if (!c) return <Empty title="Contact unavailable" />;
  const memories = (state?.characterMemories || []).filter(m => m.contact_id === c.id);
  const goals = (state?.characterGoals || []).filter(g => g.contact_id === c.id);
  const relationships = (state?.characterRelationships || []).filter(r => r.from_contact_id === c.id);
  const colleagueInteractions = (state?.colleagueCalls || [])
    .filter(call => call.caller_id === c.id || call.recipient_id === c.id)
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at));
  return (
    <>
      <AppHeader title="Contact" back={onBack} />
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
        <h3>Professional relationship with Chairman</h3>
        <div className="fact-row">
          <span>Relationship</span>
          <b>{c.relationship}</b>
        </div>
        <div className="fact-row">
          <span>Trust</span>
          <b>{c.trust}/100</b>
        </div>
        <div className="fact-row">
          <span>Respect</span>
          <b>{c.respect}/100</b>
        </div>
        <div className="fact-row">
          <span>Loyalty</span>
          <b>{c.loyalty ?? 55}/100</b>
        </div>
        <div className="fact-row">
          <span>Reputation</span>
          <b>{c.reputation ?? 55}/100</b>
        </div>
        <div className="fact-row">
          <span>Ambition</span>
          <b>{c.ambition ?? 50}/100</b>
        </div>
        <div className="fact-row">
          <span>Last contact</span>
          <b>{shortDate(c.last_contact_at) || 'Not yet'}</b>
        </div>
      </div>
      <div className="detail-section">
        <h3>Personality and personal agenda</h3>
        <RichText text={c.agenda} />
        <p className="subtle">{c.temperament}</p>
        {Array.isArray(c.expertise) && <p className="subtle">Expertise: {c.expertise.join(' · ')}</p>}
      </div>
      <div className="content-section">
        <h3>Performance &amp; reputation</h3>
        <PerformanceCard p={(state?.characterPerformance || []).find(p => p.id === c.id)} />
      </div>
      <div className="content-section">
        <h3>Internal calls with other executives</h3>
        {colleagueInteractions.map(call => {
          const otherId = call.caller_id === c.id ? call.recipient_id : call.caller_id;
          const other = state.contacts.find(person => person.id === otherId);
          const conversation = state.worldConversations?.find(item => item.id === call.conversation_id);
          return (
            <button
              className="agenda-row"
              key={call.id}
              onClick={() => conversation && onOpenGroup(conversation)}
            >
              <div className="row-copy">
                <b>
                  {call.caller_id === c.id ? 'Called' : 'Received a call from'}{' '}
                  {other?.name || 'another executive'}
                </b>
                <small>
                  {shortDate(call.started_at)} · {call.status} · Open transcript
                </small>
              </div>
              <ChevronRight size={18} />
            </button>
          );
        })}
        {!colleagueInteractions.length && (
          <p className="subtle">No internal colleague calls involving this person have been recorded yet.</p>
        )}
      </div>
      <div className="content-section">
        <h3>Independent goals</h3>
        {goals.map(g => (
          <div className="detail-section" key={g.id}>
            <b>{g.title}</b>
            <p>
              {g.goal_type} · {g.priority} · {g.status} · {g.progress}% progress
            </p>
            <RichText text={g.description} />
            <small>{previewText(g.rationale)}</small>
          </div>
        ))}
        {!goals.length && (
          <p className="subtle">
            No durable goals have been recorded yet. The character agenda engine will develop these over time.
          </p>
        )}
      </div>
      <div className="content-section">
        <h3>Relationships from {c.name.split(' ')[0]}'s perspective</h3>
        {relationships.map(r => (
          <div className="detail-section" key={r.id}>
            <b>
              {r.to_name} · {r.relationship_label}
            </b>
            <p>
              Trust {r.trust}/100 · Respect {r.respect}/100 · Loyalty {r.loyalty}/100
            </p>
            <p>
              Tension {r.tension}/100 · Familiarity {r.familiarity}/100
            </p>
          </div>
        ))}
        {!relationships.length && (
          <p className="subtle">No private character-to-character relationship has been established yet.</p>
        )}
      </div>
      <div className="content-section">
        <h3>Durable memories</h3>
        {memories.map(m => (
          <div className="detail-section" key={m.id}>
            <b>
              {m.memory_type} · {m.epistemic_status}
            </b>
            <RichText text={m.content} />
            <small>
              {m.sensitivity} · Confidence {Math.round(Number(m.confidence) * 100)}% ·{' '}
              {shortDate(m.occurred_at)}
            </small>
          </div>
        ))}
        {!memories.length && (
          <p className="subtle">
            No durable memories have been extracted yet. Conversations, calls and meetings can add memories
            over time.
          </p>
        )}
      </div>
      {edit && (
        <div className="detail-section">
          <h3>Personal voice identity</h3>
          <label>
            Dedicated Vapi assistant ID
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
