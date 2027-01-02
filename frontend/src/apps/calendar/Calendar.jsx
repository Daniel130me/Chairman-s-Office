import { useEffect, useState } from 'react';
import RichText from '../../RichText.jsx';
import { meetingProposalChoices, requestedDays } from '../../calendar-proposals.mjs';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { calendarTime, calendarDay, dayKey } from './calendar-time.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { upcomingCalls } from '../../shell/home-data.js';
import { CalendarChange } from './CalendarChange.jsx';
import { NewMeeting } from './NewMeeting.jsx';
/** A board meeting with no recorded length is taken to last this long. */
const DEFAULT_MEETING_MINUTES = 60;
/** A meeting still marked in progress this long after its start has been left open, not held. */
const IN_PROGRESS_GRACE_HOURS = 6;
/** Days shown in the week strip, starting today on the first page. */
const STRIP_DAYS = 7;
/**
 * How far back and ahead the week strip pages, in weeks. Two weeks back covers the
 * requests that still show as past (LAPSED_REQUEST_VISIBLE_DAYS on the server).
 */
const EARLIEST_WEEK = -2;
const LATEST_WEEK = 8;

// Board meeting statuses are stored as codes; the diary shows them as plain words.
const BOARD_STATUS_LABELS = Object.freeze({
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  concluded: 'Finished'
});
// A meeting whose time has gone by without it being held or finished reads as such.
const PAST_BOARD_STATUS_LABELS = Object.freeze({
  scheduled: 'Not held',
  in_progress: 'Left open'
});
function boardStatusLabel(status, past = false) {
  return (past && PAST_BOARD_STATUS_LABELS[status]) || BOARD_STATUS_LABELS[status] || String(status || '').replace(/[_-]+/g, ' ');
}

export function Calendar({ state, openNew = false, onNewOpened, onBack, onCreate, onCoordinate, onChooseSlot, onOpen, onChanged, notify }) {
  // The Boardroom's + arrives with openNew, straight on the New meeting page.
  // onNewOpened lets the caller drop that request, so coming Back to the calendar later
  // (say from a meeting opened here) shows the calendar, not the form again.
  const [creating, setCreating] = useState(openNew),
    [selectedDay, setSelectedDay] = useState(() => dayKey(new Date())),
    [weekOffset, setWeekOffset] = useState(0),
    [proposalError, setProposalError] = useState(''),
    [selectingId, setSelectingId] = useState(''),
    [coordinatingId, setCoordinatingId] = useState('');
  useEffect(() => {
    if (openNew) onNewOpened?.();
    // Once, when the calendar first opens: the request is consumed on arrival.
  }, []);
  // Requests still waiting on him, and requests whose time went by without a reply. The
  // second stay in view as past, the way an unanswered invite does on a phone.
  const allProposals = state.meetingProposals || [];
  const proposals = allProposals.filter(p => !p.lapsed);
  const pastProposals = allProposals.filter(p => p.lapsed);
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
  const allEntries = [...appointments, ...boardMeetings, ...calls].sort(
    (a, b) => new Date(a.start_at) - new Date(b.start_at)
  );
  const entries = allEntries.filter(stillAhead);
  // The week strip, today first on the first page; it pages back and forth a week at a
  // time, as a phone calendar does. A dot marks each day that has something on it.
  const todayKey = dayKey(new Date());
  const strip = Array.from({ length: STRIP_DAYS }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + weekOffset * STRIP_DAYS + i);
    return { key: dayKey(d), date: d };
  });
  function showWeek(offset) {
    const next = Math.min(LATEST_WEEK, Math.max(EARLIEST_WEEK, offset));
    setWeekOffset(next);
    const first = new Date();
    first.setDate(first.getDate() + next * STRIP_DAYS);
    setSelectedDay(next === 0 ? todayKey : dayKey(first));
  }
  // A request whose time went by unanswered sits, greyed, on the days it asked about.
  const pastRequestsByDay = new Map();
  for (const proposal of pastProposals)
    for (const key of requestedDays(proposal.proposal_text, proposal.sent_at || proposal.created_at))
      pastRequestsByDay.set(key, [...(pastRequestsByDay.get(key) || []), proposal]);
  // The chosen day lists everything on it, as a phone calendar does: what already happened
  // today stays in its place, shown as past, instead of leaving "Nothing booked".
  const onSelectedDay = allEntries.filter(e => dayKey(e.start_at) === selectedDay);
  const requestsOnSelectedDay = pastRequestsByDay.get(selectedDay) || [];
  const bookedDays = new Set([...allEntries.map(e => dayKey(e.start_at)), ...pastRequestsByDay.keys()]);
  const later = entries.filter(e => dayKey(e.start_at) > selectedDay);
  const selectedDate = strip.find(d => d.key === selectedDay)?.date || new Date();
  const selectedLabel =
    selectedDay === todayKey
      ? 'Today'
      : selectedDate.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // Tapping a past request on its day opens its card under Past requests.
  const openPastRequest = id => document.getElementById('past-request-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const renderEntry = entry => {
    const zone = entry.calendarType === 'appointment' ? entry.timezone : null;
    const past = !stillAhead(entry);
    const status =
      entry.calendarType === 'call'
        ? entry.subject || 'Call'
        : entry.calendarType === 'appointment'
          ? entry.status === 'confirmed'
            ? 'Confirmed'
            : 'Tentative'
          : 'Boardroom · ' + boardStatusLabel(entry.status, past);
    // A board meeting that has not begun can be moved or called off from here.
    const changeable = !past && entry.calendarType === 'boardroom' && entry.status === 'scheduled';
    return (
      <div
        key={entry.calendarType + ':' + entry.id}
        className={[changeable && 'agenda-item', past && 'agenda-past'].filter(Boolean).join(' ') || undefined}
      >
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
  };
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
  if (creating) return <NewMeeting state={state} onCreate={onCreate} onClose={() => setCreating(false)} />;
  return (
    <>
      <AppHeader
        title="Calendar"
        back={onBack}
        action={
          <button className="icon-circle" onClick={() => setCreating(true)} aria-label="New meeting">
            <Plus />
          </button>
        }
      />
      <div className="month-card">
        <div className="month-row">
          <button type="button" className="icon-circle" aria-label="Previous week" disabled={weekOffset <= EARLIEST_WEEK} onClick={() => showWeek(weekOffset - 1)}>
            <ChevronLeft />
          </button>
          <p>{selectedDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
          <button type="button" className="icon-circle" aria-label="Next week" disabled={weekOffset >= LATEST_WEEK} onClick={() => showWeek(weekOffset + 1)}>
            <ChevronRight />
          </button>
        </div>
        <div className="week-strip" role="radiogroup" aria-label="Day">
          {strip.map(({ key, date }) => (
            <button
              type="button"
              role="radio"
              aria-checked={key === selectedDay}
              aria-label={date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) + (bookedDays.has(key) ? ', has meetings' : '')}
              className={(key === selectedDay ? 'selected' : '') + (key === todayKey ? ' today' : '')}
              key={key}
              onClick={() => setSelectedDay(key)}
            >
              <small>{date.toLocaleDateString(undefined, { weekday: 'short' })}</small>
              <b>{date.getDate()}</b>
              <i className={bookedDays.has(key) ? 'day-dot on' : 'day-dot'} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <div className="content-section">
        <h3>{selectedLabel}</h3>
        {onSelectedDay.map(renderEntry)}
        {requestsOnSelectedDay.map(proposal => (
          <div key={'past-request:' + proposal.id} className="agenda-past">
            <button className="agenda-row" onClick={() => openPastRequest(proposal.id)}>
              <div className="agenda-date">
                <b>{calendarDay(selectedDate, null, { day: 'numeric' })}</b>
                <small>{calendarDay(selectedDate, null, { month: 'short' })}</small>
              </div>
              <div>
                <b>Meeting request · {proposal.contact_name}</b>
                <small>Not answered</small>
              </div>
              <ChevronRight size={19} />
            </button>
          </div>
        ))}
        {!onSelectedDay.length && !requestsOnSelectedDay.length && <p className="muted day-empty">Nothing booked.</p>}
      </div>
      {later.length > 0 && (
        <div className="content-section">
          <h3>Coming up</h3>
          {later.map(renderEntry)}
        </div>
      )}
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
      {pastProposals.length > 0 && (
        <div className="content-section">
          <h3>Past requests</h3>
          {pastProposals.map(proposal => {
            const firstName = proposal.contact_name.split(' ')[0];
            return (
              <div className="detail-section proposal-past" key={proposal.id} id={'past-request-' + proposal.id}>
                <div className="section-heading">
                  <b>
                    {proposal.contact_name} · {proposal.contact_title}
                  </b>
                </div>
                <div className="proposal-message">
                  <RichText text={proposal.proposal_text} />
                </div>
                <p className="muted">
                  Sent {calendarDay(proposal.sent_at || proposal.created_at, null, { weekday: 'short', day: 'numeric', month: 'short' })}. The times{' '}
                  {firstName} offered have passed without a reply.
                </p>
                <button className="link-btn" disabled={!!coordinatingId} onClick={() => coordinate(proposal)}>
                  {coordinatingId === proposal.id ? 'Arranging…' : 'Ask Amara for new times'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
