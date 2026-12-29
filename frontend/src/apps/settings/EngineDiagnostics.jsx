import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { normalizeEngineStatus } from '../../engine-status.mjs';
export function EngineDiagnostics() {
  const [status, setStatus] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    setError('');
    try {
      const raw = await api('/engine/status');
      const normalized = normalizeEngineStatus(raw);
      if (!normalized) throw new Error('Engine diagnostics returned incomplete data.');
      setStatus(normalized);
    } catch (e) {
      setStatus(null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function activate() {
    setBusy(true);
    setError('');
    try {
      await api('/engine/activate', { method: 'POST', body: {} });
      await check();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void check();
  }, []);
  const failures = (status?.stages || []).filter(x => x.consecutive_failures > 0);
  const label =
    {
      healthy: 'Running normally',
      degraded: 'Running with stage failures',
      stale: 'Heartbeat or world processing is stale',
      disabled: 'World engine disabled',
      not_started: 'Not started',
    }[status?.health] || 'Checking…';
  return (
    <div className="settings-group">
      <h3>Autonomous world engine</h3>
      {error && <p className="settings-note">{error}</p>}
      {status && (
        <>
          <div className="settings-row">
            <div>
              <b>{label}</b>
              <small>
                Engine revision {status.engine.revision ?? '—'} / expected {status.engine.expectedRevision} ·{' '}
                {status.engine.active ? 'Worker heartbeat active' : 'No recent worker heartbeat'}
              </small>
            </div>
            <span
              className={
                'status-pill ' +
                (status.health === 'healthy' ? 'positive' : status.health === 'degraded' ? 'warning' : '')
              }
            >
              {status.health === 'healthy' ? 'On' : status.health === 'degraded' ? 'Check' : 'Off'}
            </span>
          </div>
          <p className="settings-note">
            Last world processing:{' '}
            {status.world.lastCheckedAt
              ? new Date(status.world.lastCheckedAt).toLocaleString()
              : 'Not recorded'}{' '}
            · Last engine tick:{' '}
            {status.engine.lastTickAt ? new Date(status.engine.lastTickAt).toLocaleString() : 'Not recorded'}
          </p>
          <p className="settings-note">
            External indicators:{' '}
            {status.external.signalsAt
              ? new Date(status.external.signalsAt).toLocaleString()
              : 'Not yet refreshed'}{' '}
            · News:{' '}
            {status.external.newsAt ? new Date(status.external.newsAt).toLocaleString() : 'Not yet refreshed'}
          </p>
          {failures.length > 0 && (
            <div className="detail-section">
              <b>Stages needing attention</b>
              {failures.map(x => (
                <p key={x.stage}>
                  {x.stage} · {x.consecutive_failures} consecutive failure(s) · {x.last_error_code || 'error'}
                </p>
              ))}
            </div>
          )}
        </>
      )}
      <div className="card-actions">
        <button onClick={check} disabled={busy}>
          Refresh engine diagnostics
        </button>
        <button onClick={activate} disabled={busy}>
          Activate / recover engine
        </button>
      </div>
      <p className="settings-note">
        Heartbeat and provider acceptance do not guarantee a notification was displayed or a phone call rang.
        Browser delivery still requires device testing.
      </p>
    </div>
  );
}
