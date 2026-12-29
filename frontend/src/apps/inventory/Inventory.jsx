import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd, shortDate } from '../../api.js';
import SupplierRfq from '../../SupplierRfq.jsx';
import AdvancedOperations from '../../AdvancedOperations.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
import { revealOnMount } from '../../ui/reveal.js';
import { quantity } from '../../ui/format.js';
export function Inventory({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [company, setCompany] = useState(state.companies[0]?.id || ''),
    [vendor, setVendor] = useState(''),
    [description, setDescription] = useState(''),
    [lines, setLines] = useState([{ sku: '', name: '', quantity: '1', unitCost: '' }]),
    [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState(null);
  const orders = state.operations?.purchaseOrders || [],
    items = state.operations?.inventory || [],
    orderLines = state.operations?.purchaseOrderLines || [],
    negotiations = state.supplierNegotiations || [];
  function editLine(i, key, value) {
    setLines(old => old.map((l, j) => (j === i ? { ...l, [key]: value } : l)));
  }
  async function request(url, body, message) {
    setBusy(true);
    try {
      await api(url, { method: 'POST', body });
      await onChange();
      notify(message);
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function create(e) {
    e.preventDefault();
    if (
      await request(
        '/purchase-orders',
        { companyId: company, vendor, description, lines, operationKey: crypto.randomUUID() },
        'Purchase order drafted. No stock or cash changed.',
      )
    ) {
      setVendor('');
      setDescription('');
      setLines([{ sku: '', name: '', quantity: '1', unitCost: '' }]);
    }
  }
  async function act(id, action) {
    const reason = await askText(ask, { title: 'Reason to ' + action, label: 'Reason', type: 'textarea' });
    if (!reason?.trim()) return;
    await request(
      '/purchase-orders/' + id + '/' + action,
      { reason },
      'Purchase order ' + action + ' recorded.',
    );
  }
  function open(type, record, line) {
    setOperation({
      type,
      id: record.id,
      lineId: line?.id,
      quantity: '',
      amount: '',
      customer: '',
      reason: '',
      supplier: record.preferred_supplier || '',
      reorderLevel: record.reorder_level || '0',
      reorderQuantity: record.reorder_quantity || '0',
      key: crypto.randomUUID(),
      label: line?.item_name || record.name || record.po_number,
    });
  }
  function edit(key, value) {
    setOperation(old => ({ ...old, [key]: value, key: crypto.randomUUID() }));
  }
  async function submit(e) {
    e.preventDefault();
    const o = operation;
    let url, body;
    if (o.type === 'receive') {
      url = '/purchase-orders/' + o.id + '/partial-receive';
      body = { lines: [{ id: o.lineId, quantity: o.quantity }], reason: o.reason };
    } else if (o.type === 'pay') {
      url = '/purchase-orders/' + o.id + '/partial-pay';
      body = { amount: o.amount, reason: o.reason };
    } else if (o.type === 'sell') {
      url = '/inventory/' + o.id + '/sell';
      body = { quantity: o.quantity, amount: o.amount, customer: o.customer };
    } else {
      url = '/inventory/' + o.id + '/reorder';
      body = { reorderLevel: o.reorderLevel, reorderQuantity: o.reorderQuantity, supplier: o.supplier };
    }
    if (await request(url, { ...body, operationKey: o.key }, 'Inventory operation recorded.'))
      setOperation(null);
  }
  return (
    <>
      <AppHeader
        title="Inventory & Procurement"
        back={onBack}
      />
      <AdvancedOperations state={state} onChange={onChange} notify={notify} section="inventory" />
      <SupplierRfq state={state} onChange={onChange} notify={notify} />
      <div className="content-section">
        <h3>Inventory position</h3>
        {items.length === 0 && <p>No inventory items yet. Draft a purchase order to get started.</p>}
        {items.map(x => (
          <div className="detail-section" key={x.id}>
            <div className="finance-company">
              <div>
                <b>{x.name}</b>
                <small>
                  {x.sku} · {x.company_name} · Avg cost {usd(x.average_cost)}
                </small>
              </div>
              <strong>{Number(x.quantity).toLocaleString()}</strong>
            </div>
            <p>
              Stock value {usd(x.stock_value || 0)} · Reorder at {x.reorder_level || '0'}
              {Number(x.reorder_quantity) > 0 && Number(x.quantity) <= Number(x.reorder_level)
                ? ' · Low stock'
                : ''}
            </p>
            <button disabled={busy || Number(x.quantity) <= 0} onClick={() => open('sell', x)}>
              Sell stock
            </button>
            <button disabled={busy} onClick={() => open('reorder', x)}>
              Reorder settings
            </button>
          </div>
        ))}
      </div>
      {operation && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>
            {operation.type === 'receive'
              ? 'Partial receipt'
              : operation.type === 'pay'
                ? 'Partial supplier payment'
                : operation.type === 'sell'
                  ? 'Cash sale'
                  : 'Reorder settings'}{' '}
            · {operation.label}
          </h3>
          {['receive', 'sell'].includes(operation.type) && (
            <label>
              Quantity
              <input
                required
                inputMode="decimal"
                value={operation.quantity}
                onChange={e => edit('quantity', e.target.value)}
              />
            </label>
          )}
          {['pay', 'sell'].includes(operation.type) && (
            <label>
              {operation.type === 'sell' ? 'Total sale price' : 'Payment amount'} (USD)
              <input
                required
                inputMode="decimal"
                value={operation.amount}
                onChange={e => edit('amount', e.target.value)}
              />
            </label>
          )}
          {operation.type === 'sell' && (
            <label>
              Customer
              <input required value={operation.customer} onChange={e => edit('customer', e.target.value)} />
            </label>
          )}
          {['receive', 'pay'].includes(operation.type) && (
            <label>
              Reason
              <input required value={operation.reason} onChange={e => edit('reason', e.target.value)} />
            </label>
          )}
          {operation.type === 'reorder' && (
            <>
              <label>
                Minimum stock level
                <input
                  required
                  inputMode="decimal"
                  value={operation.reorderLevel}
                  onChange={e => edit('reorderLevel', e.target.value)}
                />
              </label>
              <label>
                Reorder quantity (0 disables)
                <input
                  required
                  inputMode="decimal"
                  value={operation.reorderQuantity}
                  onChange={e => edit('reorderQuantity', e.target.value)}
                />
              </label>
              <label>
                Preferred supplier (exact name on a previous received order)
                <input value={operation.supplier} onChange={e => edit('supplier', e.target.value)} />
              </label>
              <p>
                Low stock can trigger a draft using the last recorded supplier cost. A new quote is not
                confirmed.
              </p>
            </>
          )}
          <button type="submit" disabled={busy} className="primary-btn">
            Confirm
          </button>
          <button type="button" disabled={busy} onClick={() => setOperation(null)}>
            Cancel
          </button>
        </form>
      )}
      <Collapsible title="Create a purchase order" description="Order stock from a supplier">
        <form className="form-card" aria-busy={busy} onSubmit={create}>
          <h3>Create purchase order</h3>
          <label>
            Company
            <select value={company} onChange={e => setCompany(e.target.value)}>
              {state.companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Supplier
            <input required value={vendor} onChange={e => setVendor(e.target.value)} />
          </label>
          <label>
            Purpose
            <input required value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          {lines.map((l, i) => (
            <div className="detail-section" key={i}>
              <b>Line {i + 1}</b>
              {[
                ['sku', 'SKU'],
                ['name', 'Item'],
                ['quantity', 'Quantity'],
                ['unitCost', 'Unit cost (USD)'],
              ].map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    required
                    value={l[key]}
                    inputMode={key === 'quantity' || key === 'unitCost' ? 'decimal' : 'text'}
                    onChange={e => editLine(i, key, e.target.value)}
                  />
                </label>
              ))}
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines(old => old.filter((_, j) => i !== j))}>
                  Remove line
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={lines.length >= 20}
            onClick={() => setLines(old => [...old, { sku: '', name: '', quantity: '1', unitCost: '' }])}
          >
            Add order line
          </button>
          <button type="submit" className="primary-btn" disabled={busy || !company}>
            Draft purchase order
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Purchase orders</h3>
        {orders.map(o => (
          <div className="detail-section" key={o.id}>
            <b>
              {o.po_number} · {o.vendor_name}
            </b>
            <p>
              {o.company_name} · {o.status} · {usd(o.total)}
            </p>
            <RichText text={o.description} />
            {negotiations
              .filter(n => n.purchase_order_id === o.id)
              .map(n => (
                <div key={n.id}>
                  <p>
                    Supplier quote · {n.status} · {n.supplier_name}
                  </p>
                  {n.decision && <RichText text={n.decision.decision + ': ' + n.decision.reason} />}
                  {n.delivery_due_at && <p>Expected delivery: {shortDate(n.delivery_due_at)}</p>}
                </div>
              ))}
            <p>
              Received {usd(o.received_total || 0)} · Paid {usd(o.paid_total || 0)} · Credit{' '}
              {usd(o.credited_total || 0)} · Refunded {usd(o.returned_total || 0)} · Payable{' '}
              {usd(Number(o.received_total || 0) - Number(o.paid_total || 0) - Number(o.credited_total || 0))}
            </p>
            {orderLines
              .filter(l => l.purchase_order_id === o.id)
              .map(l => (
                <div key={l.id}>
                  <p>
                    {l.item_name}: {quantity(l.received_quantity || 0)} of {quantity(l.quantity)} received · {usd(l.unit_cost)}{' '}
                    each
                  </p>
                  {o.status === 'approved' && Number(l.received_quantity) < Number(l.quantity) && (
                    <button disabled={busy} onClick={() => open('receive', o, l)}>
                      Receive partial quantity
                    </button>
                  )}
                </div>
              ))}
            {o.status === 'draft' && (
              <button
                disabled={
                  busy ||
                  negotiations.some(
                    n => n.purchase_order_id === o.id && !['accepted', 'delivered'].includes(n.status),
                  )
                }
                onClick={() => act(o.id, 'approve')}
              >
                Approve
              </button>
            )}
            {o.status === 'approved' && (
              <button disabled={busy} onClick={() => act(o.id, 'receive')}>
                Receive remaining goods
              </button>
            )}
            {['approved', 'received'].includes(o.status) &&
              Number(o.received_total) > Number(o.paid_total) + Number(o.credited_total || 0) && (
                <button disabled={busy} onClick={() => open('pay', o)}>
                  Partial payment
                </button>
              )}
            {o.status === 'received' && (
              <button disabled={busy} onClick={() => act(o.id, 'pay')}>
                Settle remaining payable
              </button>
            )}
            {['draft', 'approved'].includes(o.status) && Number(o.received_total || 0) === 0 && (
              <button disabled={busy} onClick={() => act(o.id, 'cancel')}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Recent procurement activity</h3>
        {(state.operations?.procurementTransactions || []).map(t => (
          <div className="finance-company" key={t.id}>
            <div>
              <b>{t.kind.replaceAll('-', ' ')}</b>
              <small>{shortDate(t.created_at)}</small>
            </div>
            <strong>{usd(t.amount)}</strong>
          </div>
        ))}
      </div>
    </>
  );
}
