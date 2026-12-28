import { BriefcaseBusiness, ChevronRight, Plus } from 'lucide-react';
import { shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
export function Boardroom({ state, onBack, onOpen, onNew }) {
  return (
    <>
      <AppHeader
        title="Boardroom"
        back={onBack}
        action={
          <button className="icon-circle" onClick={onNew}>
            <Plus />
          </button>
        }
      />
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
          <Empty title="No meetings" />
        )}
      </div>
    </>
  );
}
