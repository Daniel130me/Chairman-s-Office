import { useState } from 'react';
import { api } from '../../api.js';
import { useSheet } from '../../ui/sheet/useSheet.js';

// Cancel or move a calendar item that has not started (lib/calendar-changes.mjs).
// kind: 'appointment' or 'boardroom'. Everyone invited is told by the server.
export function CalendarChange({ kind, item, onChanged, notify }) {
  const { confirm } = useSheet();
  const [moving, setMoving] = useState(false),
    [when, setWhen] = useState(''),
    [busy, setBusy] = useState(false);
  async function run(action, body = {}) {
    setBusy(true);
    try {
      await api(`/calendar-items/${kind}/${item.id}/${action}`, { method: 'POST', body });
      setMoving(false);
      await onChanged?.();
      notify?.(action === 'cancel' ? 'Cancelled. Everyone invited has been told.' : 'Moved. Everyone invited has been told.');
    } catch (e) {
      notify?.(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="calendar-change" aria-busy={busy}>
      {moving ? (
        <form
          onSubmit={e => {
            e.preventDefault();
            // The picker gives a local time on his device; the server stores the instant.
            if (when) run('reschedule', { startsAt: new Date(when).toISOString() });
          }}
        >
          <label>
            New date and time
            <input type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !when}>
            {busy ? 'Moving…' : 'Move'}
          </button>
          <button type="button" className="form-secondary" disabled={busy} onClick={() => setMoving(false)}>
            Keep current time
          </button>
        </form>
      ) : (
        <div className="calendar-change-actions">
          <button type="button" className="link-btn" disabled={busy} onClick={() => setMoving(true)}>
            Move
          </button>
          <button
            type="button"
            className="link-btn danger"
            disabled={busy}
            // The phone's own sheet, not a browser pop-up, so the moment stays in-world.
            onClick={async () => {
              const ok = await confirm({
                title: 'Cancel "' + item.title + '"?',
                message: 'Everyone invited will be told.',
                confirmLabel: 'Cancel meeting',
                cancelLabel: 'Keep it',
                danger: true
              });
              if (ok) run('cancel');
            }}
          >
            Cancel meeting
          </button>
        </div>
      )}
    </div>
  );
}
