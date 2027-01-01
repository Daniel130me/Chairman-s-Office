import { useState } from 'react';
import { previewText } from '../../rich-text.mjs';
import { Phone, PhoneMissed, MessageCircle, Mic } from 'lucide-react';
import { shortDate, shortTime } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { Empty } from '../../ui/Empty.jsx';
/** Call outcomes as a phone's call log words them. */
const CALL_STATUS_LABELS = { missed: 'Missed', declined: 'Declined', completed: 'Answered', ended: 'Answered', active: 'On call now' };
const callStatusLabel = status => CALL_STATUS_LABELS[status] || (status ? status[0].toUpperCase() + status.slice(1) : '');

export function Calls({ state, onBack, openContact, onDial, onMessage, onOpenGroup }) {
  const [tab, setTab] = useState('recent');
  const colleagueCalls = (state.colleagueCalls || []).map(call => ({
    ...call,
    callType: 'colleague',
    started_at: call.started_at || call.created_at,
  }));
  const recent = [
    ...state.calls,
    ...state.invites
      .filter(i => i.status === 'missed' || i.status === 'declined')
      .map(i => ({ ...i, started_at: i.due_at })),
    ...colleagueCalls,
  ].sort((a, b) => new Date(b.started_at) - new Date(a.started_at));
  const voicemail = [...state.messages.filter(m => m.channel === 'voicemail' || m.channel === 'missed-call')];
  return (
    <>
      <AppHeader title="Phone" back={onBack} />
      <div className="segments">
        {['recent', 'voicemail', 'keypad'].map(x => (
          <button className={tab === x ? 'active' : ''} onClick={() => setTab(x)} key={x}>
            {x === 'recent' ? 'Recents' : x === 'voicemail' ? 'Voicemail' : 'Contacts'}
          </button>
        ))}
      </div>
      {tab === 'voicemail' ? (
        <div className="list-area">
          {voicemail.map(m => {
            const c = state.contacts.find(c => c.id === m.contact_id);
            return (
              <div key={m.id} className="voice-list-item">
                <button className="contact-row" onClick={() => c && onMessage(c)}>
                  <Avatar name={c?.name || 'Unknown'} />
                  <div className="row-copy">
                    <strong>{c?.name || 'Executive'}</strong>
                    <small>
                      {m.direction === 'outgoing' ? 'Sent' : 'Received'} · {shortDate(m.created_at)} ·{' '}
                      {previewText(m.body)}
                    </small>
                  </div>
                </button>
                {c && (
                  <button type="button" className="link-btn" onClick={() => onDial(c)}>
                    Call back
                  </button>
                )}
                {m.audio_available && (
                  <audio controls preload="none" src={'/api/voice-notes/' + m.id + '/audio'} />
                )}
              </div>
            );
          })}
          {!voicemail.length && (
            <Empty
              title="No voicemail"
              icon={Mic}
            />
          )}
        </div>
      ) : tab === 'recent' ? (
        <div className="list-area">
          {recent.length ? (
            recent.map(x => {
              const isColleague = x.callType === 'colleague',
                c = state.contacts.find(c => c.id === (isColleague ? x.caller_id : x.contact_id)),
                other = isColleague ? state.contacts.find(c => c.id === x.recipient_id) : null,
                conversation = isColleague
                  ? state.worldConversations?.find(item => item.id === x.conversation_id)
                  : null;
              return (
                <button
                  key={(isColleague ? 'colleague:' : 'call:') + x.id}
                  className="contact-row"
                  onClick={() =>
                    isColleague ? conversation && onOpenGroup(conversation) : c && openContact(c)
                  }
                >
                  <Avatar
                    name={
                      isColleague
                        ? (c?.name || 'Executive') + ' ' + (other?.name || '')
                        : c?.name || 'Unknown'
                    }
                  />
                  <div className="row-copy">
                    <strong>
                      {isColleague
                        ? (c?.name || 'Executive') + ' ↔ ' + (other?.name || 'Executive')
                        : c?.name || 'Executive'}
                    </strong>
                    <small>
                      {isColleague ? 'Internal colleague call · ' : ''}
                      {['missed', 'declined'].includes(x.status) && <PhoneMissed size={14} aria-hidden="true" />}
                      {shortDate(x.started_at)} · {shortTime(x.started_at)} · {callStatusLabel(x.status)}
                    </small>
                  </div>
                  {isColleague ? (
                    <MessageCircle size={18} className="quiet-icon" />
                  ) : (
                    <span className="circle-action green">
                      <Phone size={19} />
                    </span>
                  )}
                </button>
              );
            })
          ) : (
            <Empty
              title="No recent calls"
              icon={Phone}
            />
          )}
        </div>
      ) : (
        <div className="list-area">
          {state.contacts.map(c => (
            <button key={c.id} className="contact-row" onClick={() => openContact(c)}>
              <Avatar name={c.name} />
              <div className="row-copy">
                <strong>{c.name}</strong>
                <small>{c.title}</small>
              </div>
              <Phone size={17} className="quiet-icon" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
