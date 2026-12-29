import RichText from './RichText.jsx';
import React, { useEffect, useState } from 'react';
import { api, shortDate, usd } from './api.js';
import { revealOnMount } from './ui/reveal.js';
export default function TravelConcierge({ state, notify, onChange }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(null);
  const trips = state.trips || [],
    bookings = state.travelBookings || [];
  async function load() {
    try {
      setData(await api('/executive-travel'));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    let live = true;
    const refresh = () =>
      api('/executive-travel')
        .then(r => {
          if (live) {
            setData(r);
            setError('');
          }
        })
        .catch(e => {
          if (live) setError(e.message);
        });
    refresh();
    const timer = setInterval(refresh, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  async function request(t) {
    if (busy) return;
    setBusy(true);
    try {
      await api('/trips/' + t.id + '/concierge', {
        method: 'POST',
        body: { operationKey: crypto.randomUUID() },
      });
      await load();
      notify('Concierge review queued. The office will notify you when ready.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  function field(k, v) {
    setForm(f => ({ ...f, [k]: v }));
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !form) return;
    setBusy(true);
    try {
      const { type, id, ...body } = form;
      await api(
        type === 'report'
          ? '/trips/' + id + '/disruption'
          : type === 'rebook'
            ? '/travel-disruptions/' + id + '/rebook'
            : type === 'decide'
              ? '/travel-rebookings/' + id + '/decide'
              : '/travel-disruptions/' + id + '/resolve',
        { method: 'POST', body },
      );
      setForm(null);
      await load();
      await onChange();
      notify('Travel record updated.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <div className="detail-section">
        <p>{error}</p>
        <button onClick={load}>Retry concierge</button>
      </div>
    );
  if (!data) return <div className="detail-section">Loading concierge…</div>;
  return (
    <div className="content-section">
      <h3>Executive travel concierge</h3>
      <p className="subtle">
        Itinerary monitoring and review. Nothing is booked or spent without your approval.
      </p>
      {trips
        .filter(t => ['planning', 'booked'].includes(t.status))
        .map(t => (
          <div key={t.id} className="detail-section">
            <b>{t.title}</b>
            <p>
              {t.origin} → {t.destination} · {shortDate(t.depart_at)}
            </p>
            <button
              disabled={busy || data.jobs.some(j => j.trip_id === t.id && j.status === 'pending')}
              onClick={() => request(t)}
            >
              Request concierge briefing
            </button>{' '}
            <button
              onClick={() =>
                setForm({ type: 'report', id: t.id, kind: 'delay', operationKey: crypto.randomUUID() })
              }
            >
              Report disruption
            </button>
            {data.jobs
              .filter(j => j.trip_id === t.id)
              .slice(0, 1)
              .map(j => (
                <p key={j.id}>
                  Concierge:{' '}
                  {j.status === 'done'
                    ? 'Brief ready'
                    : j.status === 'failed'
                      ? 'Review unavailable; retry'
                      : 'Queued for review'}
                </p>
              ))}
          </div>
        ))}
      <h3>Disruptions and calendar conflicts</h3>
      {data.disruptions.length === 0 && <p>No recorded disruptions.</p>}
      {data.disruptions.map(d => (
        <div key={d.id} className="detail-section">
          <b>
            {trips.find(t => t.id === d.trip_id)?.title || 'Trip'} · {d.kind} · {d.status}
          </b>
          <p>
            {d.description} · {d.origin === 'simulated' ? 'Provider update' : 'Recorded issue'}
          </p>
          <p>Recommended action: {d.proposed_action}</p>
          {d.booking_id && d.status === 'open' && <p>Concierge quote: {d.quote_status || 'pending'}</p>}
          {d.status === 'open' ? (
            <>
              <button onClick={() => setForm({ type: 'resolve', id: d.id, reason: '' })}>
                Record resolution
              </button>
              {d.booking_id &&
                !data.rebookings?.some(p => p.disruption_id === d.id && p.status === 'proposed') && (
                  <button
                    onClick={() =>
                      setForm({
                        type: 'rebook',
                        id: d.id,
                        provider: '',
                        description: '',
                        amount: '',
                        fee: '0',
                        reason: '',
                        operationKey: crypto.randomUUID(),
                      })
                    }
                  >
                    Propose alternative booking
                  </button>
                )}
            </>
          ) : (
            <p>Resolution: {d.reason}</p>
          )}
        </div>
      ))}
      <h3>Replacement bookings</h3>
      {(data.rebookings || []).map(p => (
        <div key={p.id} className="detail-section">
          <b>
            {p.provider} · {p.status}
          </b>
          <RichText text={p.description} />
          <p>
            Cost {usd(p.amount)} · Fee {usd(p.fee)}
          </p>
          <RichText text={p.reason} />
          {p.status === 'proposed' && (
            <>
              <button onClick={() => setForm({ type: 'decide', id: p.id, decision: 'approved', reason: '' })}>
                Approve and pay
              </button>{' '}
              <button onClick={() => setForm({ type: 'decide', id: p.id, decision: 'declined', reason: '' })}>
                Decline
              </button>
            </>
          )}
        </div>
      ))}
      <h3>Concierge briefings</h3>
      {data.briefs.map(b => (
        <div key={b.id} className="detail-section">
          <b>
            {trips.find(t => t.id === b.trip_id)?.title || 'Trip'} · {shortDate(b.created_at)}
          </b>
          <RichText text={b.body.summary} />
          {b.body.actions.map((a, i) => (
            <p key={i}>
              {a.type.replaceAll('-', ' ')}: {a.detail}
            </p>
          ))}
        </div>
      ))}
      {form && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>
            {form.type === 'report'
              ? 'Record a travel disruption'
              : form.type === 'rebook'
                ? 'Propose replacement booking'
                : form.type === 'decide'
                  ? 'Decide replacement booking'
                  : 'Resolve a travel disruption'}
          </h3>
          {form.type === 'report' ? (
            <>
              <label>
                Type
                <select value={form.kind} onChange={e => field('kind', e.target.value)}>
                  <option value="delay">Delay</option>
                  <option value="cancellation">Cancellation</option>
                  <option value="provider-change">Provider change</option>
                </select>
              </label>
              <label>
                Booking
                <select
                  value={form.bookingId || ''}
                  onChange={e => field('bookingId', e.target.value || null)}
                >
                  <option value="">Trip-wide issue</option>
                  {bookings
                    .filter(b => b.trip_id === form.id)
                    .map(b => (
                      <option key={b.id} value={b.id}>
                        {b.booking_type} · {b.provider}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Recorded issue
                <textarea
                  required
                  minLength={10}
                  value={form.description || ''}
                  onChange={e => field('description', e.target.value)}
                />
              </label>
              <label>
                Proposed response
                <textarea
                  required
                  minLength={5}
                  value={form.proposedAction || ''}
                  onChange={e => field('proposedAction', e.target.value)}
                />
              </label>
            </>
          ) : form.type === 'rebook' ? (
            <>
              {[
                ['provider', 'Replacement provider'],
                ['description', 'Replacement itinerary'],
                ['amount', 'Quoted price (USD)'],
                ['fee', 'Change fee (USD)'],
                ['reason', 'Evidence and reason'],
              ].map(([k, l]) => (
                <label key={k}>
                  {l}
                  <input required value={form[k]} onChange={e => field(k, e.target.value)} />
                </label>
              ))}
              <p>Proposal only; no money moves until approved.</p>
            </>
          ) : form.type === 'decide' ? (
            <>
              <p>
                {form.decision === 'approved'
                  ? 'Approval cancels the original booking and charges the replacement and fee to its original funding account. Any refund is separately confirmed.'
                  : 'Declining moves no funds.'}
              </p>
              <label>
                Decision reason
                <textarea
                  required
                  minLength={5}
                  value={form.reason}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <p>
                Use existing booking cancellation, refund and itinerary change controls first if needed.
                Recording this resolution does not move money.
              </p>
              <label>
                Confirmed resolution
                <textarea
                  required
                  minLength={10}
                  value={form.reason}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
            </>
          )}
          <button type="submit" className="primary-btn" disabled={busy}>
            Save record
          </button>
          <button type="button" onClick={() => setForm(null)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
