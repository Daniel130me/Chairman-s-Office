import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { api, usd } from '../../api.js';
import CorporateFinance from '../../CorporateFinance.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
export function Acquisitions({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [buyer, setBuyer] = useState(state.companies[0]?.id || ''),
    [target, setTarget] = useState(''),
    [sector, setSector] = useState(''),
    [seller, setSeller] = useState(''),
    [price, setPrice] = useState(''),
    [valuation, setValuation] = useState(''),
    [ownership, setOwnership] = useState('100'),
    [description, setDescription] = useState(''),
    [busy, setBusy] = useState(false);
  const rows = state.operations?.acquisitions || [],
    investments = state.operations?.investments || [];
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/acquisitions', {
        method: 'POST',
        body: {
          buyerCompanyId: buyer,
          targetName: target,
          targetSector: sector,
          sellerName: seller,
          purchasePrice: price,
          targetValuation: valuation || '0',
          ownershipPercentage: ownership,
          description,
          operationKey: crypto.randomUUID(),
        },
      });
      setTarget('');
      setSector('');
      setSeller('');
      setPrice('');
      setValuation('');
      setDescription('');
      await onChange();
      notify('Acquisition proposal drafted. No ownership or cash has changed.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function act(id, action) {
    const reason = await askText(ask, { title: 'Reason to ' + action, label: 'Reason', type: 'textarea' });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await api('/acquisitions/' + id + '/' + action, { method: 'POST', body: { reason } });
      await onChange();
      notify('Acquisition ' + action + ' recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader
        title="Investments & Acquisitions"
        back={onBack}
      />
      <div className="content-section">
        <h3>Acquisition pipeline</h3>
        {rows.map(x => (
          <div className="detail-section" key={x.id}>
            <b>
              {x.target_name} · {x.buyer_name}
            </b>
            <p>
              {x.status} · {x.ownership_percentage}% · Purchase {usd(x.purchase_price)} · Valuation{' '}
              {usd(x.target_valuation)}
            </p>
            <p>
              {x.seller_name} · {x.target_sector}
            </p>
            <RichText text={x.description} />
            {x.status === 'draft' && (
              <button disabled={busy} onClick={() => act(x.id, 'approve')}>
                Approve deal
              </button>
            )}
            {x.status === 'approved' && (
              <button disabled={busy} onClick={() => act(x.id, 'complete')}>
                Complete acquisition
              </button>
            )}
            {x.status === 'draft' && (
              <button disabled={busy} onClick={() => act(x.id, 'cancel')}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Portfolio holdings</h3>
        {investments.map(x => (
          <div className="finance-company" key={x.id}>
            <div>
              <b>{x.target_name}</b>
              <small>
                {x.investor_name} · {x.ownership_percentage}% · {x.status}
              </small>
            </div>
            <strong>{usd(x.current_value)}</strong>
          </div>
        ))}
      </div>
      <Collapsible title="Propose an acquisition" description="Buy a business or take a stake">
        <form className="form-card" aria-busy={busy} onSubmit={create}>
          <h3>Propose acquisition or strategic stake</h3>
          <label>
            Buyer company
            <select value={buyer} onChange={e => setBuyer(e.target.value)}>
              {state.companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target business
            <input required value={target} onChange={e => setTarget(e.target.value)} />
          </label>
          <label>
            Industry / sector
            <input required value={sector} onChange={e => setSector(e.target.value)} />
          </label>
          <label>
            Seller
            <input required value={seller} onChange={e => setSeller(e.target.value)} />
          </label>
          <label>
            Purchase price (USD)
            <input required inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} />
          </label>
          <label>
            Target valuation (USD)
            <input
              inputMode="decimal"
              value={valuation}
              onChange={e => setValuation(e.target.value)}
              placeholder="Optional"
            />
          </label>
          <label>
            Ownership percentage
            <input
              required
              inputMode="decimal"
              value={ownership}
              onChange={e => setOwnership(e.target.value)}
            />
          </label>
          <label>
            Strategic rationale
            <textarea required value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !buyer}>
            Draft proposal
          </button>
        </form>
      </Collapsible>
      {/* Accounting records for completed deals sit below the live pipeline. */}
      <CorporateFinance state={state} notify={notify} onChange={onChange} section="investments" />
    </>
  );
}
