import { useState } from 'react';
import { api, usd } from '../../api.js';
import CorporateFinance from '../../CorporateFinance.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
function LoanSchedule({ loan, installments }) {
  const [expanded, setExpanded] = useState(false);
  if (loan.status !== 'disbursed') return null;
  if (loan.schedule_version !== 1)
    return (
      <p className="subtle">Legacy financing: manual principal and interest repayment terms retained.</p>
    );
  const rows = installments.filter(i => i.loan_id === loan.id);
  const unpaid = rows.filter(
    i =>
      Number(i.principal_due) > Number(i.principal_paid) ||
      Number(i.interest_due) > Number(i.interest_paid) ||
      !i.accrued_at,
  );
  const overdue = rows.filter(i => i.overdue);
  const interest = rows.reduce((sum, i) => sum + Number(i.interest_due) - Number(i.interest_paid), 0);
  const next = unpaid[0];
  return (
    <div className="detail-section">
      <p>
        Accrued unpaid interest: <b>{usd(interest)}</b> · {overdue.length} overdue installment
        {overdue.length === 1 ? '' : 's'}
      </p>
      {next && (
        <p>
          Next unsettled installment: {next.due_date} · Principal remaining{' '}
          {usd(Number(next.principal_due) - Number(next.principal_paid))}
        </p>
      )}
      <button type="button" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide' : 'View'} repayment schedule ({rows.length})
      </button>
      {expanded &&
        rows.map(i => (
          <div key={i.id} className="finance-company">
            <div>
              <b>
                #{i.installment} · {i.due_date}
              </b>
              <small>
                {i.overdue
                  ? 'Overdue'
                  : i.accrued_at &&
                      Number(i.principal_paid) === Number(i.principal_due) &&
                      Number(i.interest_paid) === Number(i.interest_due)
                    ? 'Settled'
                    : i.accrued_at
                      ? 'Due'
                      : 'Upcoming'}{' '}
                · Principal {usd(i.principal_due)} / paid {usd(i.principal_paid)} ·{' '}
                {i.accrued_at ? 'Accrued interest' : 'Original estimated interest'}{' '}
                {usd(i.accrued_at ? i.interest_due : i.estimated_interest)} · Interest paid{' '}
                {usd(i.interest_paid)}
              </small>
            </div>
          </div>
        ))}
    </div>
  );
}
export function Loans({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const [company, setCompany] = useState(state.companies[0]?.id || ''),
    [lender, setLender] = useState(''),
    [purpose, setPurpose] = useState(''),
    [principal, setPrincipal] = useState(''),
    [rate, setRate] = useState(''),
    [term, setTerm] = useState('36'),
    [busy, setBusy] = useState(false);
  const rows = state.operations?.loans || [],
    installments = state.operations?.loanInstallments || [];
  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/loans', {
        method: 'POST',
        body: {
          companyId: company,
          lender,
          purpose,
          principal,
          annualInterestRate: rate,
          termMonths: term,
          operationKey: crypto.randomUUID(),
        },
      });
      setLender('');
      setPurpose('');
      setPrincipal('');
      setRate('');
      await onChange();
      notify('Loan proposal drafted; no debt has been incurred.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function act(id, action) {
    const reason = await askText(ask, { title: 'Reason for ' + action, label: 'Reason', type: 'textarea' });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await api('/loans/' + id + '/' + action, { method: 'POST', body: { reason } });
      await onChange();
      notify('Loan ' + action + ' recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function repay(id) {
    const answer = await ask({
      title: 'Repay loan',
      fields: [
        {
          name: 'principal',
          label: 'Principal to repay (USD)',
          type: 'money',
          defaultValue: '0',
          required: true,
          hint: 'Enter 0 to pay interest only.',
        },
        {
          name: 'interest',
          label: 'Interest payment (USD)',
          type: 'money',
          defaultValue: '0',
          required: true,
          hint: 'Enter 0 if none. Scheduled loans allow accrued interest only.',
        },
        { name: 'reason', label: 'Reason for the repayment', type: 'textarea', required: true },
      ],
      confirmLabel: 'Post repayment',
    });
    if (!answer) return;
    const { principal: p, interest, reason } = answer;
    setBusy(true);
    try {
      await api('/loans/' + id + '/repay', {
        method: 'POST',
        body: { principalPaid: p, interestPaid: interest, reason, operationKey: crypto.randomUUID() },
      });
      await onChange();
      notify('Loan repayment posted.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Company Financing" back={onBack} subtitle="Loans · debt service · cash impact" />
      <CorporateFinance state={state} notify={notify} onChange={onChange} section="loans" />
      <form className="form-card" aria-busy={busy} onSubmit={create}>
        <h3>Propose company loan</h3>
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
          Lender
          <input required value={lender} onChange={e => setLender(e.target.value)} />
        </label>
        <label>
          Purpose
          <input required value={purpose} onChange={e => setPurpose(e.target.value)} />
        </label>
        <label>
          Principal (USD)
          <input
            required
            inputMode="decimal"
            value={principal}
            onChange={e => setPrincipal(e.target.value)}
          />
        </label>
        <label>
          Annual interest rate (%)
          <input required inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} />
        </label>
        <label>
          Term (months)
          <input required inputMode="numeric" value={term} onChange={e => setTerm(e.target.value)} />
        </label>
        <button type="submit" className="primary-btn" disabled={busy || !company}>
          Create loan proposal
        </button>
      </form>
      <div className="content-section">
        <h3>Company loans</h3>
        {rows.map(l => (
          <div className="detail-section" key={l.id}>
            <b>
              {l.lender_name} · {l.company_name}
            </b>
            <p>
              {l.status} · Original {usd(l.principal)} · Outstanding {usd(l.outstanding_principal)}
            </p>
            <p>
              {l.annual_interest_rate}% annual · {l.term_months} months · {l.purpose}
            </p>
            {l.status === 'draft' && (
              <button disabled={busy} onClick={() => act(l.id, 'approve')}>
                Approve loan
              </button>
            )}
            {l.status === 'approved' && (
              <button disabled={busy} onClick={() => act(l.id, 'disburse')}>
                Disburse proceeds
              </button>
            )}
            <LoanSchedule loan={l} installments={installments} />
            {l.status === 'disbursed' && (
              <button disabled={busy} onClick={() => repay(l.id)}>
                Record repayment
              </button>
            )}
            {['draft', 'approved'].includes(l.status) && (
              <button disabled={busy} onClick={() => act(l.id, 'cancel')}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="info-note">
        Loan approval alone creates no debt. Disbursement increases cash and loans payable. Principal and
        interest repayments reduce cash and liabilities/expenses. New loans use equal principal installments
        and monthly interest on outstanding principal at each UTC due date. Early principal payments reduce
        future accrual; no mid-month interest or late fees are modeled. Original estimates assume on-time
        payments. Legacy disbursed loans retain manual terms.
      </div>
    </>
  );
}
