import RichText from './RichText.jsx';
import React, { useEffect, useState } from 'react';
import { api, usd, shortDate } from './api.js';
import { revealOnMount } from './ui/reveal.js';
import { quantity } from './ui/format.js';
export default function AdvancedOperations({ state, onChange, notify, section = 'commercial' }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(null);
  const items = state.operations?.inventory || [],
    orders = state.operations?.purchaseOrders || [],
    contracts = state.operations?.contracts || [];
  const itemName = id => items.find(i => i.id === id)?.name || 'Inventory item';
  const contractName = id => contracts.find(c => c.id === id)?.title || 'Contract';
  async function load() {
    try {
      setData(await api('/advanced-operations'));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    let active = true;
    api('/advanced-operations')
      .then(r => {
        if (active) {
          setData(r);
          setError('');
        }
      })
      .catch(e => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [state]);
  function open(type, id, extra = {}) {
    setForm({ type, id, operationKey: crypto.randomUUID(), ...extra });
  }
  function field(k, v) {
    setForm(f => ({ ...f, [k]: v }));
  }
  const input = (k, label, type = 'text') => (
    <label key={k}>
      {label}
      <input
        required
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={form?.[k] ?? ''}
        onChange={e => field(k, e.target.value)}
      />
    </label>
  );
  const select = (k, label, options) => (
    <label>
      {label}
      <select required value={form?.[k] || ''} onChange={e => field(k, e.target.value)}>
        <option value="">Choose</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  async function submit(e) {
    e.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    const { type, id, ...body } = form;
    delete body.hasInvoice;
    const routes = {
      count: '/inventory/' + id + '/stocktake',
      customer: '/stock-sales/' + id + '/return',
      supplier: '/purchase-order-lines/' + id + '/return',
      review: '/purchase-orders/' + id + '/review',
      obligation: '/contracts/' + id + '/obligation',
      complete: '/contract-obligations/' + id + '/complete',
      dispute: '/contracts/' + id + '/dispute',
      evidence: '/commercial-disputes/' + id + '/evidence',
      cure: '/commercial-disputes/' + id + '/cure',
      suspend: '/commercial-disputes/' + id + '/suspend',
      resumeSuspension: '/contract-suspensions/' + id + '/resume',
      resolve: '/commercial-disputes/' + id + '/resolve',
    };
    try {
      if (type === 'obligation' || type === 'cure') body.dueAt = new Date(body.dueAt).toISOString();
      if (type === 'suspend') body.untilAt = new Date(body.untilAt).toISOString();
      await api(routes[type], { method: 'POST', body });
      setForm(null);
      await load();
      await onChange();
      notify('Operations record saved.');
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
        <button onClick={load}>Retry operations records</button>
      </div>
    );
  if (!data) return <p className="empty-line loading">Loading…</p>;
  return (
    <div className="content-section">
      {section === 'inventory' && (
        <>
          <h3>Stocktaking and adjustments</h3>
          {!items.some(i => i.status === 'active') && !data.counts.length && (
            <p className="empty-line">No stock to count yet.</p>
          )}
          {items
            .filter(i => i.status === 'active')
            .map(i => (
              <div key={i.id} className="detail-section">
                <b>
                  {i.name} · {i.sku}
                </b>
                <p>
                  Recorded {quantity(i.quantity)} · Value {usd(i.stock_value)}
                </p>
                <button
                  onClick={() =>
                    open('count', i.id, {
                      expectedQuantity: i.quantity,
                      actualQuantity: i.quantity,
                      unitCost: i.average_cost || '0',
                    })
                  }
                >
                  Record physical count
                </button>
              </div>
            ))}
          {data.counts.map(c => (
            <div key={c.id} className="finance-company">
              <div>
                <b>{itemName(c.inventory_item_id)}</b>
                <small>
                  {quantity(c.expected_quantity)} → {quantity(c.actual_quantity)} · {c.reason}
                </small>
              </div>
              <strong>{usd(c.adjustment_value)}</strong>
            </div>
          ))}
          <h3>Customer returns</h3>
          {!data.sales.length && <p className="empty-line">No sales to take back yet.</p>}
          {data.sales.map(s => (
            <div key={s.id} className="detail-section">
              <b>
                {itemName(s.inventory_item_id)} · {s.payload?.customer}
              </b>
              <p>
                Sale {quantity(s.payload?.quantity)} · {usd(s.amount)}
              </p>
              <button onClick={() => open('customer', s.id)}>Record customer return</button>
            </div>
          ))}
          <h3>Supplier returns</h3>
          {!data.lines.length && !data.returns.length && <p className="empty-line">No deliveries received yet.</p>}
          {data.lines.map(l => (
            <div key={l.id} className="detail-section">
              <b>
                {l.item_name} · {l.vendor_name}
              </b>
              <p>
                {l.po_number} · Received {quantity(l.received_quantity)}
              </p>
              <button onClick={() => open('supplier', l.id)}>Record supplier return or credit</button>
            </div>
          ))}
          {data.returns.map(r => (
            <div key={r.id} className="finance-company">
              <div>
                <b>
                  {itemName(r.inventory_item_id)} · {r.kind} return
                </b>
                <small>
                  {quantity(r.quantity)} ·{' '}
                  {r.kind === 'customer' && r.restockable === false ? 'Non-restockable · ' : ''}
                  {Number(r.credit_value) > 0 ? 'Credit ' + usd(r.credit_value) + ' · ' : ''}
                  {r.reason}
                </small>
              </div>
              <strong>{usd(r.settlement_value)}</strong>
            </div>
          ))}
          <h3>Supplier performance</h3>
          {!data.suppliers.length && <p className="empty-line">No supplier history yet.</p>}
          {data.suppliers.map(s => (
            <div key={s.name} className="detail-section">
              <b>{s.name}</b>
              <p>
                {s.delivered}/{s.orders} delivered · {s.lateOpen} overdue
              </p>
              <p>
                {s.onTimePercent === null
                  ? 'No dated delivery history'
                  : s.onTimePercent + '% on time (' + s.datedDeliveries + ' dated deliveries)'}
              </p>
              <p>
                Quality reviews: {s.reviews.length} · {s.reviews.filter(r => r.quality !== 'accepted').length}{' '}
                with issues
              </p>
            </div>
          ))}
          {orders
            .filter(
              p =>
                !p.disposed_at &&
                Number(p.received_total) > 0 &&
                !data.reviews.some(r => r.purchase_order_id === p.id),
            )
            .map(p => (
              <div key={p.id} className="detail-section">
                <b>
                  {p.po_number} · {p.vendor_name}
                </b>
                <button onClick={() => open('review', p.id)}>Review received goods</button>
              </div>
            ))}
        </>
      )}
      {section === 'commercial' && (
        <>
          <h3>Contract enforcement</h3>
          {!contracts.some(c => !c.disposed_at && ['draft', 'active', 'disputed', 'suspended'].includes(c.status)) &&
            !data.obligations.length && <p className="empty-line">No live contracts.</p>}
          {contracts
            .filter(c => !c.disposed_at && ['draft', 'active', 'disputed', 'suspended'].includes(c.status))
            .map(c => (
              <div key={c.id} className="detail-section">
                <b>
                  {c.title} · {c.status}
                </b>
                <p>{c.counterparty}</p>
                {['draft', 'active'].includes(c.status) && (
                  <button onClick={() => open('obligation', c.id)}>Record contract obligation</button>
                )}
                {c.status === 'disputed' &&
                  data.disputes.find(d => d.contract_id === c.id && d.status === 'open') && (
                    <button
                      onClick={() =>
                        open(
                          'suspend',
                          data.disputes.find(d => d.contract_id === c.id && d.status === 'open').id,
                        )
                      }
                    >
                      Agree temporary standstill
                    </button>
                  )}
                {c.status === 'suspended' &&
                  data.suspensions
                    .filter(s => s.contract_id === c.id && ['active', 'expired'].includes(s.status))
                    .map(s => (
                      <button key={s.id} onClick={() => open('resumeSuspension', s.id)}>
                        Lift performance suspension
                      </button>
                    ))}
                {['active', 'disputed'].includes(c.status) &&
                  !data.disputes.some(d => d.contract_id === c.id && d.status === 'open') && (
                    <button onClick={() => open('dispute', c.id)}>Open commercial dispute</button>
                  )}
              </div>
            ))}
          {data.obligations.map(o => (
            <div key={o.id} className="detail-section">
              <b>
                {o.title} · {o.disposed_at ? 'Transferred · read-only' : o.status}
              </b>
              <p>
                {contractName(o.contract_id)} · {o.responsible_party} · Due {shortDate(o.due_at)}
              </p>
              <RichText text={o.description} />
              {o.evidence && <RichText text={o.evidence} />}
              {!o.disposed_at &&
                !contracts.find(c => c.id === o.contract_id)?.disposed_at &&
                ['pending', 'breached'].includes(o.status) && (
                  <button onClick={() => open('complete', o.id)}>Record fulfillment or waiver</button>
                )}
            </div>
          ))}
          <h3>Contract standstills</h3>
          {!data.suspensions.length && <p className="empty-line">No standstills in place.</p>}
          {data.suspensions.map(s => (
            <div key={s.id} className="detail-section">
              <b>
                {contractName(s.contract_id)} · {s.disposed_at ? 'Transferred · read-only' : s.status}
              </b>
              <RichText text={s.reason} />
              <p>
                Review deadline {shortDate(s.requested_until)} · Started {shortDate(s.started_at)}
              </p>
              <RichText text={s.evidence} />
              {['active', 'expired'].includes(s.status) &&
                !s.disposed_at &&
                !contracts.find(c => c.id === s.contract_id)?.disposed_at && (
                  <button onClick={() => open('resumeSuspension', s.id)}>Lift suspension</button>
                )}
            </div>
          ))}
          <h3>Customer disputes and resolutions</h3>
          {!data.disputes.length && <p className="empty-line">No disputes.</p>}
          {data.disputes.map(d => (
            <div key={d.id} className="detail-section">
              <b>
                {contractName(d.contract_id)} · {d.disposed_at ? 'Transferred · read-only' : d.status}
              </b>
              <RichText text={d.reason} />
              {data.evidence
                .filter(e => e.dispute_id === d.id)
                .map(e => (
                  <p key={e.id}>
                    {e.source}: {e.description}
                  </p>
                ))}
              {d.status === 'open' &&
              !d.disposed_at &&
              !contracts.find(c => c.id === d.contract_id)?.disposed_at ? (
                <>
                  <button onClick={() => open('evidence', d.id)}>Add evidence</button>{' '}
                  {!data.obligations.some(o => o.cure_dispute_id === d.id) && (
                    <button onClick={() => open('cure', d.id)}>Agree corrective work / cure period</button>
                  )}{' '}
                  <button onClick={() => open('resolve', d.id, { paid: '0', hasInvoice: !!d.invoice_id })}>
                    Resolve dispute
                  </button>
                </>
              ) : d.disposed_at ? (
                <p>Continuing dispute transferred to the buyer; no further seller action.</p>
              ) : (
                <p>
                  {d.resolution} · Received {usd(d.settled_amount)} · Credit {usd(d.credited_amount)} ·{' '}
                  {d.resolution_reason}
                </p>
              )}
            </div>
          ))}
        </>
      )}
      {form && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>Record {form.type}</h3>
          {form.type === 'count' && (
            <>
              <p>Expected {form.expectedQuantity}</p>
              {input('actualQuantity', 'Actual count', 'number')}
              {Number(form.expectedQuantity) === 0 &&
                input('unitCost', 'Supported cost per unit (USD)', 'number')}
            </>
          )}
          {['supplier', 'customer'].includes(form.type) && (
            <>
              {input('quantity', 'Returned quantity', 'number')}
              <p>
                Confirm the return and settlement. Supplier credits reduce unpaid balances first; only the
                paid remainder is refunded. Returns are limited to the original transaction.
              </p>
            </>
          )}
          {form.type === 'customer' && (
            <label>
              <input
                type="checkbox"
                checked={form.restockable !== false}
                onChange={e => field('restockable', e.target.checked)}
              />{' '}
              Goods are restockable (uncheck for defective or discarded goods)
            </label>
          )}
          {form.type === 'review' &&
            select('quality', 'Delivery quality', [
              ['accepted', 'Accepted'],
              ['mixed', 'Mixed'],
              ['defective', 'Defective'],
            ])}
          {form.type === 'dispute' && (
            <label>
              Linked invoice (optional)
              <select value={form.invoiceId || ''} onChange={e => field('invoiceId', e.target.value)}>
                <option value="">Use milestone invoice if available</option>
                {(state.operations?.invoices || [])
                  .filter(
                    i =>
                      i.status === 'issued' &&
                      i.company_id === contracts.find(c => c.id === form.id)?.company_id &&
                      i.customer_name.toLowerCase() ===
                        contracts.find(c => c.id === form.id)?.counterparty.toLowerCase(),
                  )
                  .map(i => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} · {usd(i.amount)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {form.type === 'obligation' && (
            <>
              {input('title', 'Title')}
              {input('description', 'Agreed requirement')}
              {select('responsibleParty', 'Responsible party', [
                ['company', 'Our company'],
                ['counterparty', 'Counterparty'],
              ])}
              {input('dueAt', 'Due date and time', 'datetime-local')}
            </>
          )}
          {form.type === 'suspend' && (
            <>
              {input('untilAt', 'Standstill review deadline', 'datetime-local')}
              <label>
                Reason
                <textarea
                  required
                  minLength={10}
                  value={form.reason || ''}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
              <label>
                Written standstill agreement / evidence
                <textarea
                  required
                  minLength={20}
                  value={form.evidence || ''}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
              <label>
                <input
                  required
                  type="checkbox"
                  checked={!!form.confirm}
                  onChange={e => field('confirm', e.target.checked)}
                />{' '}
                Confirm the parties have agreed to pause performance until the review deadline. No payment or
                termination occurs automatically.
              </label>
            </>
          )}
          {form.type === 'resumeSuspension' && (
            <>
              <label>
                Reason for lifting the standstill
                <textarea
                  required
                  minLength={10}
                  value={form.reason || ''}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
              <label>
                Written agreement / supporting evidence
                <textarea
                  required
                  minLength={20}
                  value={form.evidence || ''}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
              <label>
                <input
                  required
                  type="checkbox"
                  checked={!!form.confirm}
                  onChange={e => field('confirm', e.target.checked)}
                />{' '}
                Confirm the parties have agreed to resume performance. The underlying dispute remains open for
                resolution.
              </label>
            </>
          )}
          {form.type === 'cure' && (
            <>
              {input('title', 'Corrective action')}
              {input('description', 'Written agreement and required remedy')}
              {select('responsibleParty', 'Responsible party', [
                ['company', 'Our company'],
                ['counterparty', 'Counterparty'],
              ])}
              {input('dueAt', 'Corrective deadline', 'datetime-local')}
              <label>
                <input
                  required
                  type="checkbox"
                  checked={!!form.confirm}
                  onChange={e => field('confirm', e.target.checked)}
                />{' '}
                Confirm the agreed remedy. Collection remains suspended; no money moves.
              </label>
            </>
          )}
          {form.type === 'complete' &&
            select('status', 'Outcome', [
              ['fulfilled', 'Fulfilled'],
              ['waived', 'Authorized waiver'],
            ])}
          {form.type === 'evidence' && (
            <>
              {input('source', 'Evidence source')}
              {input('description', 'Evidence description')}
            </>
          )}
          {form.type === 'resolve' && (
            <>
              {select('resolution', 'Resolution', [
                ['resume', 'Resume contract and collection'],
                ['settle', 'Agreed final settlement'],
                ['terminate', 'Terminate and credit outstanding linked invoice'],
              ])}
              {form.resolution === 'settle' &&
                form.hasInvoice &&
                input('paid', 'Confirmed settlement cash (USD)', 'number')}
              <p>Record the agreed outcome only after reviewing evidence.</p>
            </>
          )}
          {['review', 'complete'].includes(form.type) && (
            <label>
              Supporting evidence
              <textarea
                required
                minLength={10}
                value={form.evidence || ''}
                onChange={e => field('evidence', e.target.value)}
              />
            </label>
          )}
          {['count', 'supplier', 'customer', 'dispute', 'resolve'].includes(form.type) && (
            <label>
              Reason
              <textarea
                required
                minLength={5}
                value={form.reason || ''}
                onChange={e => field('reason', e.target.value)}
              />
            </label>
          )}
          <button type="submit" className="primary-btn" disabled={busy}>
            {busy ? 'Saving…' : 'Confirm and record'}
          </button>
          <button type="button" disabled={busy} onClick={() => setForm(null)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
