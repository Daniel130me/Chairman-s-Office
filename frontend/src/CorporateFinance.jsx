import RichText from './RichText.jsx';
import React, { useEffect, useState } from 'react';
import { api, usd } from './api.js';

import GroupPeriodReport from './GroupPeriodReport.jsx';
import { revealOnMount } from './ui/reveal.js';
import { quantity } from './ui/format.js';

function DisposalReview({ holdingId, onTransfer }) {
  const [review, setReview] = useState(null),
    [error, setError] = useState(''),
    [version, setVersion] = useState(0),
    [evidence, setEvidence] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    setReview(null);
    setError('');
    setEvidence('');
    setConfirmed(false);
    onTransfer(null);
    api('/corporate-investments/' + holdingId + '/disposal-review')
      .then(r => {
        if (active) setReview(r);
      })
      .catch(e => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [holdingId, version]);
  const records = review?.operatingTransfers?.records || [];
  function confirm(v, text) {
    setConfirmed(v);
    setEvidence(text);
    onTransfer(v ? { digest: review.operatingTransfers.digest, evidence: text, confirmed: true } : null);
  }
  return (
    <section className="detail-section">
      <b>Pre-sale obligations review</b>
      {error ? (
        <p role="alert">{error}</p>
      ) : !review ? (
        <p>Checking current company records…</p>
      ) : (
        <>
          <p>Entities leaving the group: {review.companies.map(c => c.name).join(', ')}</p>
          {review.blockers.length > 0 ? (
            <>
              <p role="status">Resolve these obligations before transferring control:</p>
              {review.blockers.map(b => (
                <p key={b.label}>
                  {b.label} · {b.count}
                </p>
              ))}
            </>
          ) : (
            <p>No non-transferable blockers found in the current review.</p>
          )}
          {records.length > 0 && (
            <div className="detail-section">
              <b>Operating records to transfer to buyer ({records.length})</b>
              {records.map(r => (
                <details key={r.kind + ':' + r.id}>
                  <summary>
                    {r.kind} · {r.label} · {r.record.status}
                  </summary>
                  <p>
                    {r.kind === 'employment'
                      ? r.record.job_title + ' · annual salary ' + usd(r.record.annual_salary)
                      : r.kind === 'contract'
                        ? r.record.counterparty + ' · ' + usd(r.record.value)
                        : r.kind === 'invoice'
                          ? r.record.customer_name + ' · ' + usd(r.record.amount)
                          : r.record.vendor_name + ' · ' + usd(r.record.total)}
                  </p>
                  {r.details.obligations?.map(o => (
                    <p key={o.id}>
                      {o.title} · {o.status}
                    </p>
                  ))}
                  {r.details.lines?.map(l => (
                    <p key={l.id}>
                      {l.item_name} · {quantity(l.received_quantity)}/{quantity(l.quantity)} received
                    </p>
                  ))}
                  {r.details.disputes?.map(d => (
                    <div key={d.record.id}>
                      <p>
                        Open dispute: {d.record.reason} · {d.evidence.length} evidence records
                      </p>
                      {d.settlements.map(s => (
                        <div key={s.record.id}>
                          <p>
                            Settlement {s.record.status} · {usd(s.record.agreed_amount)} agreed ·{' '}
                            {usd(s.record.agreed_credit)} conditional credit
                          </p>
                          {s.installments.map(i => (
                            <p key={i.id}>
                              {usd(i.amount)} · {i.paid_at ? 'Receipt confirmed' : 'Outstanding'} ·{' '}
                              {new Date(i.due_at).toLocaleDateString()}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  ))}
                  {r.details.standstills?.map(s => (
                    <p key={s.id}>
                      Standstill {s.status} · review {new Date(s.requested_until).toLocaleDateString()}
                    </p>
                  ))}
                  {r.details.rfqs?.map(f => (
                    <p key={f.record.id}>Open competitive request · {f.rounds.length} quotation rounds</p>
                  ))}
                </details>
              ))}
              <label>
                Written assumption and consent evidence for every listed record
                <textarea
                  required
                  minLength={30}
                  value={evidence}
                  onChange={e => confirm(confirmed, e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={e => confirm(e.target.checked, evidence)}
                />{' '}
                Confirm buyer assumes all listed employment, contracts, receivables and purchase orders,
                including disputes, remaining installment balances, standstills, and unawarded supplier
                quotations; counterparties and employees consent as required.
              </label>
            </div>
          )}
          {review.facilities.map(f => (
            <p key={f.id}>
              {f.purpose} · {usd(f.outstanding)} ·{' '}
              {f.transferred_at ? 'Must settle before another transfer' : 'Written consent required'}
            </p>
          ))}
          <small>
            Checked {new Date(review.reviewedAt).toLocaleString()}. The server rechecks all records on
            submission; this is not approval or a guarantee of completion.
          </small>
        </>
      )}
      <button type="button" onClick={() => setVersion(v => v + 1)}>
        Refresh review
      </button>
    </section>
  );
}

export default function CorporateFinance({ state, notify, onChange, section = 'group' }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(null);
  const loans = state.operations?.loans || [],
    deals = state.operations?.acquisitions || [];
  async function load() {
    try {
      const result = await api('/corporate-finance');
      setData(result);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    let active = true;
    api('/corporate-finance')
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
  function open(type, id, kind) {
    setForm({ type, id, kind, operationKey: crypto.randomUUID() });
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
      const path =
        type === 'internal-advance'
          ? '/intercompany'
          : type === 'internal-repay'
            ? '/intercompany/' + id + '/repay'
            : type === 'external-settle'
              ? '/intercompany/' + id + '/settle-external'
              : type === 'dispose-control'
                ? '/corporate-investments/' + id + '/dispose-control'
                : type === 'pay-acquired'
                  ? '/acquisition-allocations/' + id + '/pay'
                  : type === 'adjust-intangible'
                    ? '/acquisition-allocations/' + id + '/adjust-intangible'
                    : type === 'amortization-schedule'
                      ? '/acquisition-allocations/' + id + '/amortization-schedule'
                      : type === 'cancel-amortization'
                        ? '/amortization-schedules/' + id + '/cancel'
                        : type === 'allocation'
                          ? '/acquisitions/' + id + '/allocation'
                          : type === 'diligence'
                            ? '/acquisitions/' + id + '/diligence'
                            : type === 'terms'
                              ? '/loans/' + id + '/terms'
                              : type === 'refinance'
                                ? '/loans/' + id + '/refinance'
                                : '/corporate-investments/' + id + '/adjust';
      await api(path, { method: 'POST', body });
      setForm(null);
      await load();
      await onChange();
      notify('Corporate finance record saved.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <div className="detail-section">
        <b>Corporate finance unavailable</b>
        <p>{error}</p>
        <button onClick={load}>Retry</button>
      </div>
    );
  if (!data) return <div className="detail-section">Loading corporate finance records…</div>;
  const g = data.group;
  function externalTransfers(root) {
    const ids = new Set([root]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const h of data.holdings) {
        if (
          h.status === 'active' &&
          h.target_company_id &&
          Number(h.ownership_percentage) > 50 &&
          ids.has(h.investor_company_id) &&
          !ids.has(h.target_company_id)
        ) {
          ids.add(h.target_company_id);
          changed = true;
        }
      }
    }
    return (data.facilities || [])
      .filter(
        f => Number(f.outstanding) > 0 && ids.has(f.lender_company_id) !== ids.has(f.borrower_company_id),
      )
      .map(f => ({ facilityId: f.id, outstanding: f.outstanding, evidence: '', confirmed: false }));
  }
  function transferField(i, k, v) {
    setForm(f => ({
      ...f,
      externalFacilityTransfers: f.externalFacilityTransfers.map((t, index) =>
        index === i ? { ...t, [k]: v } : t,
      ),
    }));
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
  return (
    <div className="content-section">
      {section === 'group' && (
        <>
          <h3>Corporate group accounts</h3>
          <div className="detail-section">
            <div className="card-head">
              <div>
                <b>Consolidated position</b>
                <small>
                  {g.companyCount} companies · {g.subsidiaryCount} controlled subsidiaries
                </small>
              </div>
            </div>
            {[
              ['Cash', g.cash],
              ['Assets', g.assets],
              ['Liabilities', g.liabilities],
              ['Group equity', g.equity],
              ['Revenue', g.revenue],
              ['Expenses', g.expenses],
              ['Net income', g.netIncome],
            ].map(([label, value]) => (
              <div className="fact-row" key={label}>
                <span>{label}</span>
                <b>{usd(value)}</b>
              </div>
            ))}
            {g.warnings.map(w => (
              <p key={w} className="info-note">
                {w}
              </p>
            ))}
            {/* The accountant's breakdown stays one tap away, so the headline figures lead. */}
            <details>
              <summary>Consolidation detail</summary>
              <p>
                Parent interest {usd(g.parentEquity)} · Minority interest {usd(g.nonControllingInterest)}
              </p>
              <p>
                Parent net income {usd(g.parentNetIncome)} · Minority income {usd(g.nonControllingIncome)}
              </p>
              <p>
                Internal debt eliminated {usd(g.intercompanyEliminated)} · Investment eliminated{' '}
                {usd(g.investmentEliminated)} · Net consolidation equity adjustment{' '}
                {usd(g.openingEquityEliminated)} · Modelled goodwill {usd(g.goodwill)} · Group-only bargain
                gains {usd(g.bargainPurchaseGains)} · Balance check {usd(g.balanceCheck)}
              </p>
              <p>
                Control-retaining sales reclassified to equity: gains {usd(g.controlSaleGainsReclassified)} ·
                losses {usd(g.controlSaleLossesReclassified)}
              </p>
              <p className="subtle">{g.scope}</p>
            </details>
          </div>
          <GroupPeriodReport />
          <h3>Daily group positions</h3>
          <p className="subtle">
            Recorded each day (UTC), up to 90 days. Income figures are cumulative at the time recorded, not
            daily profits.
          </p>
          {!(data.history || []).length && (
            <p className="empty-line">No daily positions recorded yet. Your finance team records them each day.</p>
          )}
          {(data.history || []).map(h => (
            <details className="detail-section" key={h.observed_day}>
              <summary>
                {h.observed_day} · {h.statement.companyCount} companies · Cash {usd(h.statement.cash)}
              </summary>
              <p>Observed {new Date(h.observed_at).toLocaleString()}</p>
              <p>
                Assets {usd(h.statement.assets)} · Liabilities {usd(h.statement.liabilities)} · Equity{' '}
                {usd(h.statement.equity)}
              </p>
              <p>
                Cumulative revenue {usd(h.statement.revenue)} · Net income {usd(h.statement.netIncome)}
              </p>
              <p>Ownership perimeter: {h.perimeter.map(c => c.name).join(', ')}</p>
            </details>
          ))}
          <h3>Intercompany treasury</h3>
          <button
            disabled={state.companies.length < 2}
            onClick={() => open('internal-advance', null, 'internal financing')}
          >
            Fund another company
          </button>
          {(data.facilities || []).map(f => (
            <div className="detail-section" key={f.id}>
              <b>
                {state.companies.find(c => c.id === f.lender_company_id)?.name || 'Former group entity'} →{' '}
                {state.companies.find(c => c.id === f.borrower_company_id)?.name || 'Former group entity'}
              </b>
              <p>
                Principal {usd(f.principal)} · Outstanding {usd(f.outstanding)}
              </p>
              <p>{f.purpose}</p>
              {f.external_direction ? (
                <>
                  <p>
                    External {f.external_direction} · Counterparty {f.transferred_to} ·{' '}
                    {f.external_transfer_evidence}
                  </p>
                  {(data.externalSettlements || [])
                    .filter(r => r.facility_id === f.id)
                    .map(r => (
                      <p key={r.id}>
                        {usd(r.amount)} · {r.reason}
                      </p>
                    ))}
                  {Number(f.outstanding) > 0 && (
                    <button
                      onClick={() =>
                        open(
                          'external-settle',
                          f.id,
                          'external ' + (f.external_direction === 'receivable' ? 'receipt' : 'payment'),
                        )
                      }
                    >
                      Record confirmed {f.external_direction === 'receivable' ? 'receipt' : 'payment'}
                    </button>
                  )}
                </>
              ) : f.transferred_at ? (
                <p>Transferred to {f.transferred_to || 'the buyer'} with subsidiary disposal.</p>
              ) : (
                Number(f.outstanding) > 0 && (
                  <button onClick={() => open('internal-repay', f.id, 'internal repayment')}>
                    Repay internal loan
                  </button>
                )
              )}
            </div>
          ))}
        </>
      )}
      {section === 'loans' && (
        <>
          <h3>Treasury & lending conditions</h3>
          {loans
            .filter(l => ['draft', 'approved', 'disbursed'].includes(l.status))
            .map(l => (
              <div className="detail-section" key={l.id}>
                <b>
                  {l.lender_name} · {l.transferred_at ? 'transferred to buyer' : l.status}
                </b>
                {data.collateral
                  .filter(x => x.loan_id === l.id)
                  .map(x => (
                    <p key={x.id}>
                      Fixed asset pool pledge: {usd(x.pledged_amount)} · {x.description}
                    </p>
                  ))}
                {data.covenants
                  .filter(x => x.loan_id === l.id)
                  .map(x => (
                    <p key={x.id}>
                      {x.kind} {usd(x.threshold)} · {x.last_status || 'Not yet checked'}
                      {x.last_actual !== null ? ' · Actual ' + usd(x.last_actual) : ''}
                    </p>
                  ))}
                {l.transferred_at ? (
                  <p>
                    Transferred to {l.transferred_to || 'the buyer'} with subsidiary disposal; historical
                    schedule retained.
                  </p>
                ) : l.status !== 'disbursed' ? (
                  <>
                    <button onClick={() => open('terms', l.id, 'collateral')}>Set collateral</button>{' '}
                    <button onClick={() => open('terms', l.id, 'minimum-cash')}>Minimum cash covenant</button>{' '}
                    <button onClick={() => open('terms', l.id, 'maximum-debt')}>Maximum debt covenant</button>{' '}
                    <button onClick={() => open('terms', l.id, 'minimum-net-assets')}>
                      Minimum net assets covenant
                    </button>{' '}
                    <button onClick={() => open('terms', l.id, 'maximum-net-debt')}>
                      Maximum net debt covenant
                    </button>
                  </>
                ) : l.schedule_version === 1 && Number(l.outstanding_principal) > 0 ? (
                  <button onClick={() => open('refinance', l.id)}>Refinance outstanding loan</button>
                ) : null}
              </div>
            ))}
          {data.refinancings.map(r => (
            <div key={r.id} className="detail-section">
              <b>Refinancing completed</b>
              <p>
                Principal paid {usd(r.principal_paid)} · Interest paid {usd(r.interest_paid)}
              </p>
              <RichText text={r.reason} />
            </div>
          ))}
        </>
      )}
      {section === 'investments' && (
        <>
          <h3>Acquisition due diligence</h3>
          {deals
            .filter(x => ['draft', 'approved'].includes(x.status))
            .map(d => (
              <div key={d.id} className="detail-section">
                <b>{d.target_name}</b>
                <p>
                  {d.diligence_required
                    ? 'Four areas must be cleared before approval and completion.'
                    : 'Legacy proposal; diligence can still be recorded.'}
                </p>
                {Number(d.ownership_percentage) > 50 && (
                  <>
                    <p>
                      Opening allocation:{' '}
                      {data.allocations?.some(a => a.acquisition_id === d.id)
                        ? 'Recorded'
                        : 'Not recorded; legacy zero-assets model'}
                    </p>
                    {d.status === 'draft' && (
                      <button
                        onClick={() => {
                          const a = data.allocations?.find(x => x.acquisition_id === d.id);
                          setForm({
                            type: 'allocation',
                            id: d.id,
                            kind: 'acquisition allocation',
                            cash: a?.acquired_cash || '0',
                            fixedAssets: a?.acquired_fixed_assets || '0',
                            intangibles: a?.acquired_intangibles || '0',
                            payables: a?.acquired_payables || '0',
                            intangibleEvidence: a?.intangible_evidence || '',
                            payableCreditor: a?.payable_creditor?.startsWith('Multiple creditors')
                              ? ''
                              : a?.payable_creditor || '',
                            payableSchedule: (data.payableCreditors || [])
                              .filter(p => p.allocation_id === a?.id)
                              .map(p => p.creditor + ' | ' + p.amount + ' | ' + p.evidence)
                              .join('\n'),
                            evidence: a?.evidence || '',
                            negativeNetAssetsReview: a?.negative_net_assets_review || '',
                            bargainPurchaseReview: a?.bargain_purchase_review || '',
                            allOpeningLiabilitiesRecorded: false,
                          });
                        }}
                      >
                        Record acquired assets
                      </button>
                    )}
                  </>
                )}
                {['financial', 'legal', 'commercial', 'operational'].map(area => {
                  const r = data.diligence.find(x => x.acquisition_id === d.id && x.area === area);
                  return (
                    <div key={area}>
                      <p>
                        {area} · {r?.status || 'pending'} {r?.evidence ? ' · ' + r.evidence : ''}
                      </p>
                      <button
                        onClick={() => {
                          open('diligence', d.id, area);
                          setForm(f => ({
                            ...f,
                            area,
                            status: r?.status || 'pending',
                            evidence: r?.evidence || '',
                          }));
                        }}
                      >
                        Record {area} review
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          <h3>Acquired intangible assets</h3>
          <p>
            Record documented non-cash amortization or impairment; the acquisition-date valuation remains in
            history.
          </p>
          {(data.allocations || [])
            .filter(
              a =>
                Number(a.acquired_intangibles) > 0 &&
                deals.some(d => d.id === a.acquisition_id && d.status === 'completed'),
            )
            .map(a => {
              const rows = (data.intangibleAdjustments || []).filter(r => r.allocation_id === a.id),
                remaining = Number(a.acquired_intangibles) - rows.reduce((s, r) => s + Number(r.amount), 0),
                schedules = (data.amortizationSchedules || []).filter(r => r.allocation_id === a.id),
                activeSchedule = schedules.find(r => r.status === 'active');
              return (
                <div className="detail-section" key={a.id}>
                  <b>{deals.find(d => d.id === a.acquisition_id)?.target_name}</b>
                  <p>
                    Opening value {usd(a.acquired_intangibles)} · Remaining {usd(remaining)}
                  </p>
                  {rows.map(r => (
                    <p key={r.id}>
                      {r.kind} · {usd(r.amount)} · {r.evidence}
                    </p>
                  ))}
                  {schedules.map(s => (
                    <p key={s.id}>
                      Monthly schedule · {s.status} · {s.months_remaining} months remaining · Next{' '}
                      {String(s.next_due_day).slice(0, 10)} {s.cancellation_reason || ''}
                    </p>
                  ))}
                  {a.disposed_at ? (
                    <p>Former subsidiary · archived</p>
                  ) : (
                    remaining > 0 && (
                      <>
                        {activeSchedule ? (
                          <button
                            onClick={() =>
                              open('cancel-amortization', activeSchedule.id, 'cancel-amortization')
                            }
                          >
                            Cancel schedule
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => open('amortization-schedule', a.id, 'amortization-schedule')}
                            >
                              Start monthly schedule
                            </button>{' '}
                            <button
                              onClick={() => open('adjust-intangible', a.id, 'intangible-amortization')}
                            >
                              Record amortization
                            </button>
                          </>
                        )}{' '}
                        <button onClick={() => open('adjust-intangible', a.id, 'intangible-impairment')}>
                          Record impairment
                        </button>
                      </>
                    )
                  )}
                </div>
              );
            })}
          <h3>Acquired creditor balances</h3>
          {(data.payableCreditors || [])
            .filter(p => deals.some(d => d.id === p.acquisition_id && d.status === 'completed'))
            .map(p => (
              <div className="detail-section" key={p.id}>
                <b>
                  {p.company_name} · {p.creditor}
                </b>
                <p>
                  Original {usd(p.amount)} · Paid {usd(p.paid)} · Outstanding {usd(p.outstanding)}
                </p>
                {(data.payablePayments || [])
                  .filter(x => x.creditor_id === p.id)
                  .map(x => (
                    <p key={x.id}>
                      Payment {usd(x.amount)} · {new Date(x.created_at).toLocaleString()} · {x.evidence}
                    </p>
                  ))}
                {p.disposed_at && <p>Transferred with former subsidiary; historical record only.</p>}
                {!p.disposed_at && Number(p.outstanding) > 0 && (
                  <button
                    onClick={() =>
                      setForm({
                        type: 'pay-acquired',
                        id: p.allocation_id,
                        creditorId: p.id,
                        kind: 'acquired creditor payment',
                        amount: '',
                        evidence: '',
                        operationKey: crypto.randomUUID(),
                      })
                    }
                  >
                    Record payment to this creditor
                  </button>
                )}
              </div>
            ))}
          <h3>Disposed subsidiaries</h3>
          {(data.disposals || []).map(d => (
            <div key={d.id} className="detail-section">
              <b>
                {d.subsidiary_name} · archived · {(d.disposed_company_ids || []).length || 1} entities
              </b>
              <p>
                Buyer {d.buyer} · Stake sold {d.stake_sold}% · Retained {d.retained_stake}%
              </p>
              <p>
                Proceeds {usd(d.proceeds)} · Retained valuation {usd(d.retained_value)} · Disposal-date group
                gain/loss {usd(d.group_gain)}
              </p>
              <p>
                Closing assets {usd(d.closing_statement.assets)} · Liabilities{' '}
                {usd(d.closing_statement.liabilities)} · Goodwill removed {usd(d.goodwill)}
              </p>
              <p>
                Consolidated revenue to disposal {usd(d.closing_statement.revenue)} · net income to disposal{' '}
                {usd(d.closing_statement.netIncome)} · companies {d.closing_statement.companyCount || 1} ·
                intercompany facilities transferred{' '}
                {
                  (d.closing_statement.intercompanyFacilities || []).filter(x => Number(x.outstanding) > 0)
                    .length
                }{' '}
                · internal balances assumed {usd(d.closing_statement.intercompanyEliminated || 0)} · assumed
                loans {(d.closing_statement.transferredLoans || []).length} · trade payables transferred{' '}
                {(d.closing_statement.transferredPayables || []).length} · assumed debt and payables{' '}
                {usd(d.closing_statement.totalAssumedDebt || 0)}
              </p>
              {d.closing_statement.operatingTransfer && (
                <details>
                  <summary>
                    Buyer-assumed operating records ({d.closing_statement.operatingTransfer.records.length})
                  </summary>
                  <RichText text={d.closing_statement.operatingTransfer.evidence} />
                  {d.closing_statement.operatingTransfer.records.map(r => (
                    <p key={r.kind + ':' + r.id}>
                      {r.kind} · {r.label} · {r.record.status}
                    </p>
                  ))}
                </details>
              )}
              {d.debt_assumption_evidence && <p>Debt assumption evidence: {d.debt_assumption_evidence}</p>}
              {(d.closing_statement.transferredLoans || []).map(l => (
                <p key={l.id}>
                  Buyer-assumed loan · {l.company_name} · {l.lender_name} · principal{' '}
                  {usd(l.outstanding_principal)} · accrued interest {usd(l.accrued_interest_due)}
                </p>
              ))}
              {(d.closing_statement.transferredPayables || []).map(p => (
                <p key={p.creditor_id || p.allocation_id}>
                  Buyer-assumed payable · {p.company_name} · {p.creditor} · outstanding {usd(p.outstanding)}
                </p>
              ))}
              <RichText text={d.reason} />
            </div>
          ))}
          <h3>Investment carrying amounts</h3>
          {data.holdings.map(h => (
            <div className="detail-section" key={h.id}>
              <b>
                {h.target_name} · {h.status}
              </b>
              <p>
                Stake {h.ownership_percentage}% · Original cost {usd(h.cost_basis)} · Carrying value{' '}
                {usd(h.carrying_amount ?? h.cost_basis)}
              </p>
              {h.status === 'active' && (
                <>
                  {h.target_company_id && Number(h.ownership_percentage) > 50 && (
                    <button
                      onClick={() =>
                        setForm({
                          type: 'dispose-control',
                          id: h.id,
                          kind: 'transfer subsidiary control',
                          stakeSold: h.ownership_percentage,
                          proceeds: '',
                          retainedValue: '0',
                          buyer: '',
                          reason: '',
                          valuationEvidence: '',
                          debtAssumptionEvidence: '',
                          externalFacilityTransfers: externalTransfers(h.target_company_id),
                          confirmTransfer: false,
                          operationKey: crypto.randomUUID(),
                        })
                      }
                    >
                      Transfer control / exit subsidiary
                    </button>
                  )}
                  <button onClick={() => open('adjust', h.id, 'impairment')}>Recognize impairment</button>
                  {(!h.target_company_id || Number(h.ownership_percentage) > 50.01) && (
                    <>
                      {' '}
                      <button onClick={() => open('adjust', h.id, 'disposal')}>
                        {h.target_company_id ? 'Sell stake (retain control)' : 'Sell minority stake'}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          ))}
          {data.adjustments.map(r => (
            <div key={r.id} className="detail-section">
              <b>
                {r.kind} · {usd(r.amount)}
              </b>
              <RichText text={r.reason} />
              {r.proceeds !== null && (
                <p>
                  Proceeds {usd(r.proceeds)} · Stake sold {r.stake_sold}%
                </p>
              )}
            </div>
          ))}
        </>
      )}
      {form && (
        <form ref={revealOnMount} className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>
            {form.type === 'refinance'
              ? 'Approve replacement financing'
              : form.type === 'diligence'
                ? 'Record diligence'
                : form.kind.replaceAll('-', ' ')}
          </h3>
          {form.type === 'internal-advance' && (
            <>
              {['lenderCompanyId', 'borrowerCompanyId'].map((k, i) => (
                <label key={k}>
                  {i ? 'Receiving company' : 'Lending company'}
                  <select required value={form[k] || ''} onChange={e => field(k, e.target.value)}>
                    <option value="">Select company</option>
                    {state.companies.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {input('amount', 'Internal principal (USD)', 'number')}
              {input('purpose', 'Business purpose')}
            </>
          )}
          {form.type === 'external-settle' && (
            <>
              {input('amount', 'Confirmed amount (USD)', 'number')}
              <label>
                Payment or receipt evidence
                <textarea
                  required
                  minLength={10}
                  value={form.reason || ''}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={!!form.confirmed}
                  onChange={e => field('confirmed', e.target.checked)}
                />{' '}
                Confirm the settlement
              </label>
            </>
          )}
          {form.type === 'internal-repay' && (
            <>
              {input('amount', 'Repayment (USD)', 'number')}
              {input('reason', 'Repayment reason')}
            </>
          )}
          {form.type === 'diligence' && (
            <>
              <label>
                Status
                <select value={form.status} onChange={e => field('status', e.target.value)}>
                  <option value="pending">Pending</option>
                  <option value="cleared">Cleared</option>
                  <option value="blocked">Blocked</option>
                </select>
              </label>
              <label>
                Recorded supporting evidence
                <textarea
                  required
                  minLength={10}
                  value={form.evidence}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
            </>
          )}
          {form.type === 'dispose-control' && (
            <>
              <DisposalReview
                key={form.id}
                holdingId={form.id}
                onTransfer={v => field('operatingTransfer', v)}
              />
              {input('stakeSold', 'Percentage points sold', 'number')}
              {input('proceeds', 'Confirmed cash proceeds (USD)', 'number')}
              {input('retainedValue', 'Retained investment fair value (USD; zero for full exit)', 'number')}
              {input('buyer', 'External buyer')}
              <label>
                Valuation and transfer evidence
                <textarea
                  required
                  minLength={10}
                  value={form.valuationEvidence}
                  onChange={e => field('valuationEvidence', e.target.value)}
                />
              </label>
              <label>
                Buyer debt-assumption evidence (required if loans or acquired payables are outstanding;
                identify every lender and trade creditor, plus the agreement/consent)
                <textarea
                  value={form.debtAssumptionEvidence || ''}
                  onChange={e => field('debtAssumptionEvidence', e.target.value)}
                />
              </label>
              {(form.externalFacilityTransfers || []).map((t, i) => (
                <div key={t.facilityId} className="detail-section">
                  <b>Cross-boundary facility · {usd(t.outstanding)}</b>
                  <p>
                    {data.facilities.find(f => f.id === t.facilityId)?.purpose} · {t.facilityId.slice(0, 8)}
                  </p>
                  <label>
                    Written consent and continuing settlement terms
                    <textarea
                      required
                      minLength={30}
                      value={t.evidence}
                      onChange={e => transferField(i, 'evidence', e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      required
                      checked={t.confirmed}
                      onChange={e => transferField(i, 'confirmed', e.target.checked)}
                    />{' '}
                    Confirm buyer and remaining company agree to this exact balance
                  </label>
                </div>
              ))}
              <label>
                Reason
                <textarea
                  required
                  minLength={10}
                  value={form.reason}
                  onChange={e => field('reason', e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={form.confirmTransfer}
                  onChange={e => field('confirmTransfer', e.target.checked)}
                />{' '}
                Confirm control transfers and former subsidiary operations become read-only.
              </label>
              <p>
                Cross-boundary loans may continue as external balances with explicit written consent.
                Documented operating records can transfer with the legal entities; open disputes, approvals,
                HR cases and other non-transferable blockers must be resolved first. Disbursed loans and
                acquired trade payables can transfer only with written buyer-assumption evidence identifying
                every creditor. A retained stake is a passive investment.
              </p>
            </>
          )}
          {form.type === 'amortization-schedule' && (
            <>
              {input('months', 'Remaining useful life (months)', 'number')}
              <p>
                Monthly non-cash charge starts on the first day of next UTC month; impairment reduces future
                charges.
              </p>
              <label>
                Useful-life evidence
                <textarea
                  required
                  minLength={10}
                  value={form.evidence || ''}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
            </>
          )}
          {form.type === 'cancel-amortization' && (
            <label>
              Cancellation reason
              <textarea
                required
                minLength={10}
                value={form.reason || ''}
                onChange={e => field('reason', e.target.value)}
              />
            </label>
          )}
          {form.type === 'adjust-intangible' && (
            <>
              {input('amount', 'Documented non-cash charge (USD)', 'number')}
              <label>
                Useful life and period calculation, or recoverable-value evidence
                <textarea
                  required
                  minLength={10}
                  value={form.evidence || ''}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
            </>
          )}
          {form.type === 'pay-acquired' && (
            <>
              <label>
                Creditor
                <select
                  required
                  value={form.creditorId || ''}
                  onChange={e => field('creditorId', e.target.value)}
                >
                  {(data.payableCreditors || [])
                    .filter(p => p.allocation_id === form.id && !p.disposed_at && Number(p.outstanding) > 0)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.creditor} · outstanding {usd(p.outstanding)}
                      </option>
                    ))}
                </select>
              </label>
              {input('amount', 'Confirmed payment (USD)', 'number')}
              <label>
                Payment evidence
                <textarea
                  required
                  minLength={10}
                  value={form.evidence}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
            </>
          )}
          {form.type === 'allocation' && (
            <>
              {input('cash', 'Acquired cash (USD)', 'number')}
              {input('fixedAssets', 'Acquired fixed assets (USD)', 'number')}
              {input('intangibles', 'Identifiable intangible assets (USD)', 'number')}
              {Number(form.intangibles) > 0 &&
                input('intangibleEvidence', 'Intangible valuation and useful-life evidence')}
              {input('payables', 'Total acquired trade payables (USD)', 'number')}
              {Number(form.payables) > 0 && (
                <>
                  <label>
                    Single creditor (used when the schedule below is blank)
                    <input
                      value={form.payableCreditor || ''}
                      onChange={e => field('payableCreditor', e.target.value)}
                    />
                  </label>
                  <label>
                    Creditor schedule (optional for one creditor; for multiple, one per line: creditor |
                    amount | evidence; keep each evidence entry on one line)
                    <textarea
                      value={form.payableSchedule || ''}
                      onChange={e => field('payableSchedule', e.target.value)}
                    />
                  </label>
                </>
              )}
              <label>
                Supporting valuation evidence
                <textarea
                  required
                  minLength={10}
                  value={form.evidence}
                  onChange={e => field('evidence', e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={form.allOpeningLiabilitiesRecorded}
                  onChange={e => field('allOpeningLiabilitiesRecorded', e.target.checked)}
                />{' '}
                Confirm all opening liabilities are recorded
              </label>
              {Number(form.payables) >
                Number(form.cash) + Number(form.fixedAssets) + Number(form.intangibles) && (
                <label>
                  Negative net asset review: liability completeness, independent valuation and funding
                  rationale
                  <textarea
                    required
                    minLength={30}
                    value={form.negativeNetAssetsReview || ''}
                    onChange={e => field('negativeNetAssetsReview', e.target.value)}
                  />
                </label>
              )}
              <label>
                Bargain purchase reassessment (required when consideration is below acquired net asset share)
                <textarea
                  value={form.bargainPurchaseReview || ''}
                  onChange={e => field('bargainPurchaseReview', e.target.value)}
                />
              </label>
              <p>
                Negative opening net assets and bargain purchases require documented independent reassessment
                and completed diligence. Other unrecorded liabilities remain unsupported.
              </p>
            </>
          )}
          {form.type === 'terms' &&
            (form.kind === 'collateral' ? (
              <>
                {input('amount', 'Pledged fixed asset value (USD)', 'number')}
                {input('description', 'Describe recorded fixed asset pool')}
              </>
            ) : (
              <>
                {input('threshold', 'Covenant threshold (USD)', 'number')}
                <p>
                  Net debt = loan liabilities + accrued interest − cash. Net assets = recorded assets −
                  recorded liabilities. Breaches are reported, not automatic default or seizure.
                </p>
              </>
            ))}
          {form.type === 'refinance' && (
            <>
              {input('lender', 'New lender')}
              {input('principal', 'New principal (USD)', 'number')}
              {input('annualInterestRate', 'Annual interest rate (%)', 'number')}
              {input('termMonths', 'Term in months', 'number')}
              {[
                ['collateralAmount', 'Replacement pledge (USD, optional)'],
                ['collateralDescription', 'Pledge description (if secured)'],
                ['minimumCash', 'Minimum cash covenant (USD, optional)'],
                ['maximumDebt', 'Maximum debt covenant (USD, optional)'],
                ['minimumNetAssets', 'Minimum net assets (USD, optional)'],
                ['maximumNetDebt', 'Maximum net debt (USD, optional)'],
              ].map(([k, l]) => (
                <label key={k}>
                  {l}
                  <input value={form[k] || ''} onChange={e => field(k, e.target.value)} />
                </label>
              ))}
              <p>
                Submitting records your approval and atomically pays off the old loan with new proceeds and
                available cash. Optional security and covenants can be recorded with the replacement loan.
              </p>
            </>
          )}
          {form.type === 'adjust' &&
            (form.kind === 'impairment' ? (
              input('amount', 'Impairment (USD)', 'number')
            ) : (
              <>
                {input('stakeSold', 'Percentage points sold', 'number')}
                {input('proceeds', 'Sale proceeds (USD)', 'number')}
              </>
            ))}
          {['adjust', 'refinance'].includes(form.type) && (
            <label>
              Evidence and reason
              <textarea required value={form.reason || ''} onChange={e => field('reason', e.target.value)} />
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
