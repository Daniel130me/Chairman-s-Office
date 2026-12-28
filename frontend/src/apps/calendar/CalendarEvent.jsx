import RichText from '../../RichText.jsx';
import { calendarTime, calendarDay } from './calendar-time.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
export function CalendarEvent({ event, state, onBack }) {
  const attendees = (Array.isArray(event.attendees) ? event.attendees : []).map(
    id => state.contacts.find(c => c.id === id)?.name || id,
  );
  const coordinator = state.contacts.find(c => c.id === event.coordinator_contact_id);
  const date = calendarDay(event.starts_at, event.timezone, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const start = calendarTime(event.starts_at, event.timezone),
    end = calendarTime(event.ends_at, event.timezone);
  const confirmed = event.status === 'confirmed';
  return (
    <>
      <AppHeader
        title="Calendar invitation"
        back={onBack}
        subtitle={confirmed ? 'Confirmed appointment' : 'Tentative calendar hold'}
      />
      <div className="content-section">
        <div className="detail-section">
          <h2>{event.title}</h2>
          <p>
            <b>{confirmed ? 'Confirmed' : 'Tentative · awaiting confirmation'}</b>
          </p>
          <p>
            <b>Date:</b> {date}
          </p>
          <p>
            <b>Time:</b> {start} – {end} {event.timezone_label || ''}
          </p>
          <p>
            <b>Participants:</b> {attendees.join(', ') || 'Not specified'}
          </p>
          <p>
            <b>Coordinated by:</b> {coordinator?.name || 'Executive Office'}
          </p>
          <h3>Agenda</h3>
          <RichText text={event.agenda || 'No agenda was supplied.'} />
        </div>
      </div>
      <div className="info-note">
        This invitation is stored in Chairman’s Office. It does not send an external email or synchronise with
        Google Calendar or Outlook.
      </div>
    </>
  );
}
