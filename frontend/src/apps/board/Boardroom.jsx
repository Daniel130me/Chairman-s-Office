import { BriefcaseBusiness, ChevronRight, Plus } from 'lucide-react';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
/** "Tue 29 Dec, 10:00" in the phone's own time, like a calendar row. */
function meetingWhen(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return (
    d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) +
    ', ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  );
}

export function Boardroom({ state, onBack, onOpen, onNew }) {
  return (
    <>
      <AppHeader
        title="Boardroom"
        back={onBack}
        action={
          <button className="icon-circle" onClick={onNew} aria-label="Schedule a meeting">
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
                {meetingWhen(m.start_at)} · {(m.attendees || []).length} people
                {m.status === 'concluded' ? ' · Concluded' : ''}
              </small>
            </div>
            <ChevronRight />
          </button>
        ))}
        {!state.meetings.length && (
          <Empty title="No meetings" description="Schedule one with the + button or from Calendar." />
        )}
      </div>
    </>
  );
}
