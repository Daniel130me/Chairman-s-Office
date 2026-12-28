import { BriefcaseBusiness, ChevronRight, Plus } from 'lucide-react';
import { shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function Boardroom({ state, onBack, onOpen, onNew }) {
  return (
    <>
      <AppHeader
        title="Boardroom"
        back={onBack}
        subtitle="Where strategic decisions are made"
        action={
          <button className="icon-circle" onClick={onNew}>
            <Plus />
          </button>
        }
      />
      <div className="board-hero">
        <div className="board-graphic">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <p>THE BOARDROOM</p>
        <h2>
          Every voice matters.
          <br />
          Every decision counts.
        </h2>
        <small>Conduct multi-executive discussions with distinct perspectives and persistent minutes.</small>
        <Primary onClick={onNew}>
          <Plus size={17} /> Schedule a meeting
        </Primary>
      </div>
      <div className="content-section">
        <h3>Meetings</h3>
        {state.meetings.map(m => (
          <button key={m.id} className="agenda-row" onClick={() => onOpen(m)}>
            <div className="agenda-date">
              <BriefcaseBusiness size={24} />
            </div>
            <div>
              <b>{m.title}</b>
              <small>
                {shortDate(m.start_at)} · {m.status}
              </small>
            </div>
            <ChevronRight />
          </button>
        ))}
        {!state.meetings.length && (
          <Empty
            title="Your board awaits"
            description="Schedule a session to convene your leadership team."
          />
        )}
      </div>
    </>
  );
}
