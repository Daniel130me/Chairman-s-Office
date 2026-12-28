import RichText from '../../RichText.jsx';
import { previewText } from '../../rich-text.mjs';
import { Phone, MessageCircle, ChevronRight } from 'lucide-react';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
export function Assistant({ state, user, onBack, onMessage, onCall, onOpen }) {
  const chief = state.contacts.find(x => x.title === 'Chief of Staff');
  const matters = state.threads.filter(t => t.status === 'open');
  return (
    <>
      <AppHeader title="Executive Office" back={onBack} subtitle="Your private chief of staff" />
      <div className="assistant-hero">
        <div className="assistant-glow" />
        <Avatar name={chief?.name || 'Chief of Staff'} size={78} />
        <h2>
          Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}
          , Chairman.
        </h2>
        <p>“Your office is up to date. I have your priorities ready whenever you are.”</p>
        <span>{chief?.name} · Chief of Staff</span>
      </div>
      <div className="assistant-actions">
        <button onClick={onMessage}>
          <MessageCircle /> Message {chief?.name || 'your chief of staff'}
        </button>
        <button onClick={onCall}>
          <Phone /> Call the office
        </button>
      </div>
      <div className="content-section">
        <div className="section-heading">
          <h3>Requires your attention</h3>
          <span>{matters.length} open</span>
        </div>
        {matters.slice(0, 5).map(t => (
          <button className="matter-mini" key={t.id} onClick={() => onOpen(t)}>
            <span className={'priority-dot ' + t.priority} />
            <div>
              <b>{t.title}</b>
              <small>{previewText(t.summary)}</small>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
      <div className="content-section">
        <div className="section-heading">
          <h3>Today in your world</h3>
        </div>
        <RichText
          className="section-copy"
          text={state.events?.[0]?.body || 'Your executive world is moving forward.'}
        />
      </div>
    </>
  );
}
