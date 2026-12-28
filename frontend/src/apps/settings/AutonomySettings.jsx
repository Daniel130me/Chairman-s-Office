import { useEffect, useState } from 'react';
import { api } from '../../api.js';
export function AutonomySettings({ notify }) {
  const [data, setData] = useState(null),
    [limit, setLimit] = useState('0'),
    [paused, setPaused] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function refresh() {
    try {
      const r = await api('/autonomy/usage');
      if (!r.policy) return;
      setData(r);
      setLimit(String(r.policy.dailyAttemptLimit));
      setPaused(r.policy.paused);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/autonomy/policy', { method: 'POST', body: { dailyAttemptLimit: Number(limit), paused } });
      await refresh();
      notify('Autonomous AI policy saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const today = new Date().toISOString().slice(0, 10),
    // The daily limit counts answered calls; failed attempts on unavailable providers are free.
    attempts = (data?.usage || []).filter(x => x.day === today).reduce((n, x) => n + Number(x.successes), 0);
  return (
    <div className="settings-group">
      <h3>Autonomous living world</h3>
      <p className="settings-note">
        Characters can continue working while your phone is closed. No default AI usage cap is imposed. Direct
        interactions are separate.
      </p>
      <form className="form-card" onSubmit={save}>
        <h4>Autonomous AI controls</h4>
        <label>
          Daily AI call limit (0 = unlimited)
          <input
            type="number"
            min="0"
            max="100000"
            step="1"
            required
            value={limit}
            onChange={e => setLimit(e.target.value)}
          />
        </label>
        <label>
          <input type="checkbox" checked={paused} onChange={e => setPaused(e.target.checked)} /> Pause
          autonomous model requests
        </label>
        <p className="subtle">
          Pausing model requests does not undo already recorded decisions, stop deterministic business
          reconciliation or block your direct conversations.
        </p>
        <button className="primary-btn" type="submit" disabled={busy || !data}>
          Save autonomy policy
        </button>
      </form>
      <p>AI calls answered today (UTC): {data ? attempts : 'Unavailable'}</p>
      <p className="settings-note">
        Only answered calls count towards the limit; failed attempts on unavailable providers do not. Voice is excluded.
      </p>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={refresh}>
        Refresh usage
      </button>
      <details>
        <summary>Last 7 days by provider and stage</summary>
        {(data?.usage || []).map(x => (
          <p key={x.day + '-' + x.provider + '-' + x.stage}>
            {x.day} · {x.provider} · {x.stage}: {x.attempts} attempts, {x.successes} accepted responses
          </p>
        ))}
      </details>
    </div>
  );
}
