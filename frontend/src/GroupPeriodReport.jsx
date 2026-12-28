import React, { useState } from 'react';
import { api, usd } from './api.js';
export default function GroupPeriodReport() {
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(today.slice(0, 7) + '-01'),
    [end, setEnd] = useState(today),
    [report, setReport] = useState(null),
    [closes, setCloses] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const query = (s, e) => new URLSearchParams({ start: s, end: e });
  async function run(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setReport(null);
    setCloses([]);
    setConfirmed(false);
    try {
      const [r, h] = await Promise.all([
        api('/corporate-finance/period?' + query(start, end)),
        api('/corporate-finance/period-closes?' + query(start, end)),
      ]);
      setReport(r);
      setCloses(h.closes);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const latest = closes[0],
    changed = latest && report && latest.report_digest !== report.digest;
  async function close(e) {
    e.preventDefault();
    if (busy || !report || !confirmed) return;
    setBusy(true);
    setError('');
    try {
      await api('/corporate-finance/period-close', {
        method: 'POST',
        body: {
          start: report.start,
          end: report.end,
          digest: report.digest,
          reason,
          confirm: true,
          confirmRevision: !!changed,
          operationKey: crypto.randomUUID(),
        },
      });
      const h = await api('/corporate-finance/period-closes?' + query(report.start, report.end));
      setCloses(h.closes);
      setReason('');
      setConfirmed(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h3>Group income by period</h3>
      <form className="form-card" aria-busy={busy} onSubmit={run}>
        <label>
          From (UTC)
          <input
            type="date"
            required
            max={end}
            value={start}
            onChange={e => {
              setStart(e.target.value);
              setReport(null);
            }}
          />
        </label>
        <label>
          Through (UTC)
          <input
            type="date"
            required
            min={start}
            max={today}
            value={end}
            onChange={e => {
              setEnd(e.target.value);
              setReport(null);
            }}
          />
        </label>
        <button type="submit" className="primary-btn" disabled={busy}>
          {busy ? 'Working…' : 'Calculate period'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="detail-section">
          <b>
            {report.start} through {report.end}
          </b>
          <p>
            Adjusted revenue {usd(report.revenue)} · Expenses {usd(report.expenses)} · Net income{' '}
            {usd(report.netIncome)}
          </p>
          {report.parentNetIncome !== null ? (
            <p>
              Parent income {usd(report.parentNetIncome)} · Non-controlling income{' '}
              {usd(report.nonControllingIncome)}
            </p>
          ) : (
            <p role="status">Historical allocation unavailable until ownership records reconcile.</p>
          )}
          {(report.ownershipWarnings || []).map(w => (
            <p key={w}>{w}</p>
          ))}
          <p>
            Control sale gains removed {usd(report.controlSaleGains)} · Losses removed{' '}
            {usd(report.controlSaleLosses)}
          </p>
          <p>
            Disposal adjustment {usd(report.disposalAdjustment)} · Bargain gains {usd(report.bargainGain)}
          </p>
          {report.pendingEconomicCatchup > 0 && (
            <p role="status">Economic catch-up pending for {report.pendingEconomicCatchup} companies.</p>
          )}
          {report.companies.map(c => (
            <p key={c.company_id}>
              {c.name}
              {c.disposed_at ? ' (former entity)' : ''} · {usd(c.netIncome)}
            </p>
          ))}
          <small>{report.scope}</small>
          <h3>Reviewed period close</h3>
          {latest && (
            <p>
              {changed
                ? 'Late activity changed the live report. Record a revised close if appropriate.'
                : 'Current figures match the latest reviewed close.'}
            </p>
          )}
          {report.end < today &&
            !report.pendingEconomicCatchup &&
            report.parentNetIncome !== null &&
            (!latest || changed) && (
              <form className="form-card" aria-busy={busy} onSubmit={close}>
                <label>
                  Closing evidence and review notes
                  <textarea
                    required
                    minLength={10}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={e => setConfirmed(e.target.checked)}
                    required
                  />{' '}
                  Confirm {changed ? 'revised' : 'reviewed'} close for these exact figures
                </label>
                <button type="submit" className="primary-btn" disabled={busy || !confirmed}>
                  {changed ? 'Save revised close' : 'Save reviewed close'}
                </button>
              </form>
            )}
          {report.end === today && <p>Today is still open. Close completed UTC days only.</p>}
          {closes.map(c => (
            <details key={c.id}>
              <summary>
                Revision {c.revision} · {new Date(c.created_at).toLocaleString()} · {usd(c.report.netIncome)}
              </summary>
              <p>
                Parent {usd(c.report.parentNetIncome)} · Minority {usd(c.report.nonControllingIncome)}
              </p>
              <p>{c.reason}</p>
            </details>
          ))}
          <small>
            Reviewed closes are immutable records, not a hard accounting lock or statutory certification.
          </small>
        </div>
      )}
    </>
  );
}
