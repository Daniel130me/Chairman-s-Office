import { useState } from 'react';
import { ChevronLeft, Check } from 'lucide-react';
import { ChipPicker, peopleOptions } from '../../ui/ChipPicker.jsx';
import { localMeetingTime } from './calendar-time.js';

/**
 * A new boardroom meeting, full screen as a phone calendar's "new event" page.
 * Opened by the Calendar's + button; onCreate posts it and the screen closes on success.
 */
export function NewMeeting({ state, onCreate, onClose }) {
  const [title, setTitle] = useState(''),
    [date, setDate] = useState(localMeetingTime()),
    [attendees, setAttendees] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const ready = title.trim() && attendees.length > 0 && !busy;
  async function save(e) {
    e.preventDefault();
    if (!ready) return;
    const start = Date.parse(date);
    if (!Number.isFinite(start) || start <= Date.now()) {
      setError('Choose a time that has not passed yet.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onCreate({ title: title.trim(), start_at: new Date(start).toISOString(), attendees });
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="compose-screen" aria-busy={busy} onSubmit={save}>
      <div className="compose-head">
        <button type="button" className="icon-circle" onClick={onClose} aria-label="Close without saving">
          <ChevronLeft />
        </button>
        <b>New meeting</b>
        <button type="submit" className="compose-send" disabled={!ready} aria-label="Save meeting">
          <Check size={20} />
        </button>
      </div>
      <div className="compose-body">
        <input
          className="compose-line compose-title"
          type="text"
          name="meeting-title"
          autoComplete="off"
          aria-label="Title"
          placeholder="Title"
          required
          maxLength={160}
          value={title}
          onChange={e => setTitle(e.target.value)}
        />
        <label className="compose-field">
          <span>Starts</span>
          <input type="datetime-local" name="meeting-start" required value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <p className="compose-note">In the boardroom. Everyone invited is told.</p>
        <ChipPicker
          label="Invite"
          placeholder="Find someone"
          options={peopleOptions(state.contacts)}
          value={attendees}
          onChange={setAttendees}
        />
        {error && (
          <p className="form-feedback error" role="alert">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
