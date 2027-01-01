import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { meetingProposalChoices } from '../../calendar-proposals.mjs';
import { CalendarDays, ChevronRight, Plus } from 'lucide-react';
import { localMeetingTime, calendarTime, calendarDay } from './calendar-time.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Empty } from '../../ui/Empty.jsx';
import { Primary } from '../../ui/Primary.jsx';
import { upcomingCalls } from '../../shell/home-data.js';
import { CalendarChange } from './CalendarChange.jsx';
/** A board meeting with no recorded length is taken to last this long. */
const DEFAULT_MEETING_MINUTES = 60;
/** A meeting still marked in progress this long after its start has been left open, not held. */
const IN_PROGRESS_GRACE_HOURS = 6;

// Board meeting statuses are stored as codes; the diary shows them as plain words.
const BOARD_STATUS_LABELS = Object.freeze({
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  concluded: 'Finished'
});
function boardStatusLabel(status) {
  return BOARD_STATUS_LABELS[status] || String(status || '').replace(/[_-]+/g, ' ');
}

export function Calendar({ state, onBack, onCreate, onCoordinate, onChooseSlot, onOpen, onChanged, notify }) {
  const [form, setForm] = useState(false),
    [title, setTitle] = useState('Executive leadership review'),
    [date, setDate] = useState(localMeetingTime()),
    [attendees, setAttendees] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [proposalError, setProposalError] = useState(''),
    [selectingId, setSelectingId] = useState(''),
    [coordinatingId, setCoordinatingId] = useState('');
  const proposals = state.meetingProposals || [];
  const appointments = (state.calendarEvents || [])
    .filter(e => e.status !== 'cancelled')
    .map(e => ({ ...e, calendarType: 'appointment', start_at: e.starts_at }));
  const boardMeetings = (state.meetings || [])
    .filter(m => m.status !== 'cancelled')
    .map(m => ({ ...m, calendarType: 'boardroom' }));
  // Calls his people have booked with him sit on the calendar like any other commitment.
  const calls = upcomingCalls(state).map(c => ({
    id: c.id,
    title: c.title,
    start_at: c.startsAt,
    calendarType: 'call',
    subject: c.record.subject
  }));
  // Upcoming means not yet over: a meeting that has finished, or one left open for hours
  // after its time, no longer belongs at the top of the diary.
  const now = Date.now();
  const stillAhead = e => {
    const start = new Date(e.start_at).getTime();
    const end = e.ends_at ? new Date(e.ends_at).getTime() : start + (Number(e.duration_minutes) || DEFAULT_MEETING_MINUTES) * 6e4;
    if (e.status === 'concluded') return false; // held and finished, even if it ended early
    if (e.status === 'in_progress') return start > now - IN_PROGRESS_GRACE_HOURS * 36e5;
    return end > now;
  };
  const entries = [...appointments, ...boardMeetings, ...calls].filter(stillAhead).sort(
    (a, b) => new Date(a.start_at) - new Date(b.start_at)
  );
  async function coordinate(proposal) {
    if (coordinatingId) return;
    setProposalError('');
    setCoordinatingId(proposal.id);
    try {
      await onCoordinate(proposal.id);
    } catch (e) {
      setProposalError(e.message || 'Amara could not coordinate this meeting yet.');
    } finally {
      setCoordinatingId('');
    }
  }
  async function chooseSlot(proposal, choice) {
    if (selectingId || coordinatingId) return;
    setProposalError('');
    setSelectingId(proposal.id);
    try {
      await onChooseSlot(proposal.id, choice.optionText);
    } catch (e) {
      setProposalError(e.message || 'That proposed time could not be selected.');
    } finally {
      setSelectingId('');
    }
  }
  return (
    <>
      <AppHeader
        title="Calendar"
        back={onBack}
        action={
          <button
            className="icon-circle"
            onClick={() => setForm(!form)}
            aria-label={form ? 'Close new meeting' : 'Schedule a meeting'}
            aria-expanded={form}
          >
            <Plus />
          </button>
        }
      />
      <div className="month-card">
        <p>
          {new Date().toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric'
          })}
        </p>
        <div className="week-strip">
          {Array.from({ length: 7 }, (_, i) => {
            const d = new Date();
            d.setDate(d.getDate() + i);
            return (
              <span className={i === 0 ? 'today' : ''} key={i}>
                <small>{d.toLocaleDateString(undefined, { weekday: 'short' })}</small>
                <b>{d.getDate()}</b>
              </span>
            );
          })}
        </div>
      </div>
      {proposals.length > 0 && (
        <div className="content-section">
          <div className="section-heading">
            <h3>Meeting requests</h3>
            <span>{proposals.length}</span>
          </div>
          {proposalError && (
            <p className="form-feedback error" role="alert">
              {proposalError}
            </p>
          )}
          {proposals.map(proposal => {
            const choices = meetingProposalChoices(proposal.proposal_text),
              hasPreferred = !!proposal.chairman_preferred_start_at,
              locked = proposal.status === 'coordinating' || proposal.status === 'scheduled';
            return (
              <div className="detail-section" key={proposal.id}>
                <div className="section-heading">
                  <b>
                    {proposal.contact_name} · {proposal.contact_title}
                  </b>
                  {proposal.priority === 'high' && <span className="priority-label">Urgent</span>}
                </div>
                <div className="proposal-message">
                  <RichText text={proposal.proposal_text} />
                </div>
                {proposal.agenda && (
                  <div className="proposal-agenda">
                    <b>Agenda</b>
                    <RichText text={proposal.agenda} />
                  </div>
                )}
                {choices.length > 0 && (
                  <div className="proposal-options">
                    <b>Proposed times</b>
                    <div className="proposal-option-list">
                      {choices.map(choice => (
                        <button
                          type="button"
                          className="proposal-time-choice"
                          key={choice.key}
                          disabled={locked || selectingId === proposal.id}
                          onClick={() => chooseSlot(proposal, choice)}
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                    <small>Pick a time. Amara will confirm it with {proposal.contact_name.split(' ')[0]}.</small>
                  </div>
                )}
                {hasPreferred && (
                  <small className="proposal-selected-time">
                    Selected for confirmation:{' '}
                    {calendarDay(proposal.chairman_preferred_start_at, proposal.chairman_preferred_timezone, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric'
                    })}{' '}
                    · {calendarTime(proposal.chairman_preferred_start_at, proposal.chairman_preferred_timezone)}{' '}
                    {proposal.chairman_preferred_timezone_label || ''}
                  </small>
                )}
                <p className="muted">
                  {proposal.status === 'coordinating'
                    ? 'Amara is speaking with ' + proposal.contact_name + '.'
                    : proposal.status === 'needs-chairman'
                      ? 'Still needs a time.'
                      : hasPreferred
                        ? 'Waiting for ' + proposal.contact_name.split(' ')[0] + ' to confirm.'
                        : 'Not booked yet.'}
                </p>
                <button
                  className="primary-btn"
                  disabled={
                    !!coordinatingId || proposal.status === 'coordinating' || (choices.length > 0 && !hasPreferred)
                  }
                  onClick={() => coordinate(proposal)}
                >
                  {coordinatingId === proposal.id
                    ? 'Arranging…'
                    : proposal.status === 'coordinating'
                      ? 'Amara is coordinating'
                      : hasPreferred
                        ? 'Ask Amara to confirm this time'
                        : choices.length > 0
                          ? 'Choose a time above'
                          : proposal.status === 'needs-chairman'
                            ? 'Ask Amara to follow up'
                            : 'Ask Amara to coordinate'}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {form && (
        <form
          className="form-card"
          aria-busy={busy}
          onSubmit={async e => {
            e.preventDefault();
            if (busy || !attendees.length) return;
            setError('');
            if (!title.trim() || !Number.isFinite(Date.parse(date)) || Date.parse(date) <= Date.now()) {
              setError('Enter a meeting title and a future date and time.');
              return;
            }
            setBusy(true);
            try {
              await onCreate({
                title: title.trim(),
                start_at: new Date(date).toISOString(),
                attendees
              });
              setForm(false);
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Schedule a boardroom meeting</h3>
          <label>
            Meeting title
            <input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label>
            Date and time
            <input type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
          </label>
          <p className="field-title">Attendees</p>
          <div className="chips">
            {state.contacts.map(c => (
              <button
                type="button"
                key={c.id}
                aria-pressed={attendees.includes(c.id)}
                className={attendees.includes(c.id) ? 'selected' : ''}
                onClick={() => setAttendees(a => (a.includes(c.id) ? a.filter(x => x !== c.id) : [...a, c.id]))}
              >
                {c.name}
              </button>
            ))}
          </div>
          {error && (
            <p className="form-feedback error" role="alert">
              {error}
            </p>
          )}
          <Primary type="submit" disabled={busy || !attendees.length}>
            {busy ? 'Scheduling…' : 'Schedule meeting'}
          </Primary>
          <button type="button" className="form-secondary" disabled={busy} onClick={() => setForm(false)}>
            Cancel
          </button>
        </form>
      )}
      <div className="content-section">
        <h3>Upcoming</h3>
        {entries.length ? (
          entries.map(entry => {
            const zone = entry.calendarType === 'appointment' ? entry.timezone : null;
            const status =
              entry.calendarType === 'call'
                ? entry.subject || 'Call'
                : entry.calendarType === 'appointment'
                  ? entry.status === 'confirmed'
                    ? 'Confirmed'
                    : 'Tentative'
                  : 'Boardroom · ' + boardStatusLabel(entry.status);
            // A board meeting that has not begun can be moved or called off from here.
            const changeable = entry.calendarType === 'boardroom' && entry.status === 'scheduled';
            return (
              <div key={entry.calendarType + ':' + entry.id} className={changeable ? 'agenda-item' : undefined}>
                <button className="agenda-row" onClick={() => entry.calendarType !== 'call' && onOpen(entry)}>
                  <div className="agenda-date">
                    <b>{calendarDay(entry.start_at, zone, { day: 'numeric' })}</b>
                    <small>{calendarDay(entry.start_at, zone, { month: 'short' })}</small>
                  </div>
                  <div>
                    <b>{entry.title}</b>
                    <small>
                      {calendarTime(entry.start_at, zone)} · {status}
                    </small>
                  </div>
                  <ChevronRight size={19} />
                </button>
                {changeable && <CalendarChange kind="boardroom" item={entry} onChanged={onChanged} notify={notify} />}
              </div>
            );
          })
        ) : (
          <Empty title="No upcoming events" icon={CalendarDays} />
        )}
      </div>
    </>
  );
}
