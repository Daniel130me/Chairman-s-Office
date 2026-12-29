import RichText from './RichText.jsx';
import React, { useEffect, useState } from 'react';
import { api, usd, shortDate } from './api.js';
import { revealOnMount } from './ui/reveal.js';
export default function DisputePaymentPlans({ state, onChange, notify }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(null);
  async function load() {
    try {
      const [plans, ops] = await Promise.all([api('/dispute-payment-plans'), api('/advanced-operations')]);
      setData({ ...plans, disputes: ops.disputes });
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) void load();
    }, 20000);
    return () => clearInterval(timer);
  }, []);
  function field(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }
  function line(i, key, value) {
    setForm(f => ({
      ...f,
      installments: f.installments.map((l, j) => (i === j ? { ...l, [key]: value } : l)),
    }));
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !form) return;
    setBusy(true);
    try {
      const { type, id, ...body } = form;
      if (['create', 'revise'].includes(type))
        body.installments = body.installments.map(i => ({
          amount: i.amount,
          dueAt: new Date(i.dueAt).toISOString(),
        }));
      await api(
        type === 'create'
          ? '/commercial-disputes/' + id + '/payment-plan'
          : type === 'pay'
            ? '/dispute-installments/' + id + '/pay'
            : type === 'revise'
              ? '/dispute-payment-plans/' + id + '/revise'
              : '/dispute-payment-plans/' + id + '/cancel',
        { method: 'POST', body },
      );
      setForm(null);
      await load();
      await onChange();
      notify('Settlement record saved.');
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
        <button onClick={load}>Retry installment records</button>
      </div>
    );
  if (!data) return <div className="detail-section">Loading installment agreements…</div>;
  const invoice = id => state.operations?.invoices?.find(i => i.id === id);
  return (
    <div className="content-section">
      <h3>Negotiated installment settlements</h3>
      <p>
        Record a confirmed agreement. Cash is posted only when payment evidence is recorded; a conditional
        credit is posted after the last installment.
      </p>
      {data.disputes
        .filter(
          d =>
            d.status === 'open' &&
            !d.disposed_at &&
            d.invoice_id &&
            !data.plans.some(p => p.dispute_id === d.id && p.status === 'active'),
        )
        .map(d => (
          <div key={d.id} className="detail-section">
            <b>
              {invoice(d.invoice_id)?.invoice_number || 'Disputed invoice'} ·{' '}
              {usd(invoice(d.invoice_id)?.amount || 0)}
            </b>
            <RichText text={d.reason} />
            <button
              onClick={() =>
                setForm({
                  type: 'create',
                  id: d.id,
                  agreement: '',
                  operationKey: crypto.randomUUID(),
                  installments: [
                    { amount: '', dueAt: '' },
                    { amount: '', dueAt: '' },
                  ],
                })
              }
            >
              Record installment agreement
            </button>
          </div>
        ))}
      {data.plans.map(p => {
        const rows = data.installments.filter(i => i.plan_id === p.id),
          paid = rows.filter(i => i.paid_at),
          first = rows.find(i => !i.paid_at);
        return (
          <div key={p.id} className="detail-section">
            <b>
              {invoice(p.invoice_id)?.invoice_number || 'Invoice'} ·{' '}
              {p.disposed_at ? 'Transferred · read-only' : p.status}
            </b>
            <p>
              Agreed {usd(p.agreed_amount)} · Conditional credit {usd(p.agreed_credit)} · {paid.length}/
              {rows.length} confirmed
            </p>
            <RichText text={p.agreement} />
            {rows.map(i => (
              <div key={i.id}>
                <p>
                  {i.installment_number}. {usd(i.amount)} · {shortDate(i.due_at)} ·{' '}
                  {i.paid_at ? 'Paid' : i.overdue_reported_at ? 'Overdue' : 'Pending'}
                </p>
                {i.payment_evidence && <RichText text={i.payment_evidence} />}
                {!p.disposed_at && p.status === 'active' && first?.id === i.id && (
                  <button onClick={() => setForm({ type: 'pay', id: i.id, evidence: '' })}>
                    Confirm payment received
                  </button>
                )}
              </div>
            ))}
            {!p.disposed_at && p.status === 'active' && paid.length > 0 && (
              <button
                onClick={() =>
                  setForm({
                    type: 'revise',
                    id: p.id,
                    expectedRevision: p.revision,
                    operationKey: crypto.randomUUID(),
                    agreement: '',
                    installments: [{ amount: '', dueAt: '' }],
                  })
                }
              >
                Renegotiate remaining installments
              </button>
            )}
            {(data.revisions || [])
              .filter(r => r.plan_id === p.id)
              .map(r => (
                <p key={r.id}>
                  Revision {r.revision} · {r.agreement} · previously received {usd(r.confirmed_paid)}
                </p>
              ))}
            {!p.disposed_at && p.status === 'active' && !paid.length && (
              <button onClick={() => setForm({ type: 'cancel', id: p.id, reason: '' })}>
                Cancel unpaid agreement
              </button>
            )}
          </div>
        );
      })}
      {form && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>
            {form.type === 'create'
              ? 'Record agreed schedule'
              : form.type === 'revise'
                ? 'Renegotiate remaining schedule'
                : form.type === 'pay'
                  ? 'Confirm installment receipt'
                  : 'Cancel unpaid plan'}
          </h3>
          {['create', 'revise'].includes(form.type) ? (
            <>
              <label>
                Agreement and evidence
                <textarea
                  required
                  minLength={10}
                  value={form.agreement}
                  onChange={e => field('agreement', e.target.value)}
                />
              </label>
              {form.installments.map((i, j) => (
                <div className="detail-section" key={j}>
                  <b>Installment {j + 1}</b>
                  <label>
                    Amount (USD)
                    <input
                      required
                      inputMode="decimal"
                      value={i.amount}
                      onChange={e => line(j, 'amount', e.target.value)}
                    />
                  </label>
                  <label>
                    Due date
                    <input
                      required
                      type="datetime-local"
                      value={i.dueAt}
                      onChange={e => line(j, 'dueAt', e.target.value)}
                    />
                  </label>
                  {form.installments.length > (form.type === 'revise' ? 1 : 2) && (
                    <button
                      type="button"
                      onClick={() =>
                        field(
                          'installments',
                          form.installments.filter((_, k) => k !== j),
                        )
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                disabled={form.installments.length >= 24}
                onClick={() => field('installments', [...form.installments, { amount: '', dueAt: '' }])}
              >
                Add installment
              </button>
            </>
          ) : (
            <label>
              {form.type === 'pay' ? 'Confirmed payment evidence' : 'Cancellation reason'}
              <textarea
                required
                minLength={form.type === 'pay' ? 10 : 5}
                value={form.type === 'pay' ? form.evidence : form.reason}
                onChange={e => field(form.type === 'pay' ? 'evidence' : 'reason', e.target.value)}
              />
            </label>
          )}
          <button type="submit" className="primary-btn" disabled={busy}>
            Confirm
          </button>
          <button type="button" onClick={() => setForm(null)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
