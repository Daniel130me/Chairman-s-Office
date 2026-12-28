import { useState } from 'react';
import RichText from '../../RichText.jsx';
import { HandCoins } from 'lucide-react';
import { api, usd } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function Deals({ state, onBack, onChange, notify }) {
  const [editing, setEditing] = useState(null),
    [amount, setAmount] = useState(''),
    [busy, setBusy] = useState(false);
  async function act(t, b, prefer) {
    setBusy(true);
    try {
      await api(`/tenders/${t.id}/${prefer ? 'prefer' : 'negotiate'}`, {
        method: 'POST',
        body: prefer ? { bidId: b.id } : { bidId: b.id, amount: Number(amount) },
      });
      notify(prefer ? 'Preferred bidder recorded' : 'Counteroffer submitted');
      await onChange();
      setEditing(null);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Deals" back={onBack} subtitle="Bids, tenders and negotiations" />
      <div className="deals-hero">
        <HandCoins size={27} />
        <div>
          <h3>Commercial opportunities</h3>
          <p>Make considered choices. Every decision has consequences.</p>
        </div>
      </div>
      <div className="content-section">
        <h3>Customer pipeline</h3>
        {(state.operations?.opportunities || []).map(o => (
          <div className="detail-section" key={o.id}>
            <div className="row-head">
              <b>{o.proposal?.title || o.company_name + ' opportunity'}</b>
              <small>{o.stage}</small>
            </div>
            <p>
              {o.company_name} · {o.customer_company} · {usd(o.proposed_value)}
            </p>
            <p>{o.proposal?.scope || 'Evaluating possible customer fit.'}</p>
            {o.negotiation && <RichText text={'Customer: ' + o.negotiation.reason} />}
            {(state.operations?.milestones || [])
              .filter(m => m.opportunity_id === o.id)
              .map(m => (
                <p key={m.id}>
                  Milestone: {m.status} · {usd(m.amount)}
                  {m.payment_decision ? ' · ' + m.payment_decision.reason : ''}
                </p>
              ))}
          </div>
        ))}
        {!(state.operations?.opportunities || []).length && (
          <p className="subtle">No commercial opportunities recorded yet.</p>
        )}
        <h3>Tenders and bids</h3>
        {state.tenders.map(t => (
          <div className="tender" key={t.id}>
            <div className="tender-title">
              <h3>{t.title}</h3>
              <small>{t.status}</small>
            </div>
            <p>
              Indicative budget: <b>{usd(t.budget)}</b>
            </p>
            {t.bids.map(b => {
              const c = state.contacts.find(c => c.id === b.contact_id);
              return (
                <div className="bid" key={b.id}>
                  <div className="bid-top">
                    <strong>{c?.company}</strong>
                    <b>{usd(b.amount)}</b>
                  </div>
                  <p>
                    {b.weeks} weeks · Quality {b.quality}/100 · {b.risk} risk
                  </p>
                  <div className="bid-buttons">
                    <button
                      onClick={() => {
                        setEditing(editing === b.id ? null : b.id);
                        setAmount(String(b.amount));
                      }}
                    >
                      Negotiate
                    </button>
                    <button onClick={() => act(t, b, true)} disabled={busy || b.status === 'preferred'}>
                      {b.status === 'preferred' ? 'Preferred ✓' : 'Select preferred'}
                    </button>
                  </div>
                  {editing === b.id && (
                    <div className="counter-form">
                      <input
                        type="number"
                        aria-label="Counteroffer amount in USD"
                        min="1"
                        step="0.01"
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                      />
                      <Primary
                        disabled={busy || !Number.isFinite(Number(amount)) || Number(amount) < 1}
                        onClick={() => act(t, b, false)}
                      >
                        Submit offer
                      </Primary>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
