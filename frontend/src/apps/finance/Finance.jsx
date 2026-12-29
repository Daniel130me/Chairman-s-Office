import { useState } from 'react';
import { api, usd, shortDate } from '../../api.js';
import CorporateFinance from '../../CorporateFinance.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Collapsible } from '../../ui/Collapsible.jsx';
/** Transactions shown on the Bank home screen (the server sends the latest 100). */
const RECENT_ACTIVITY_LIMIT = 25;

export function Finance({ state, onBack, onChange, notify }) {
  const [company, setCompany] = useState(state.companies[0]?.id || ''),
    [kind, setKind] = useState('expense'),
    [amount, setAmount] = useState(''),
    [description, setDescription] = useState(''),
    [busy, setBusy] = useState(false),
    [key, setKey] = useState(() => crypto.randomUUID());
  const [assignee, setAssignee] = useState(''),
    [title, setTitle] = useState(''),
    [detail, setDetail] = useState(''),
    [taskKey, setTaskKey] = useState(() => crypto.randomUUID()),
    [taskType, setTaskType] = useState('general');
  const cash = state.companies.reduce((a, c) => a + Number(c.cash), 0),
    revenue = state.companies.reduce((a, c) => a + Number(c.revenue), 0),
    expenses = state.companies.reduce((a, c) => a + Number(c.expenses), 0),
    // The most recent movements across every account, newest first, like a bank statement.
    recent = (state.economy?.journal || []).slice(0, RECENT_ACTIVITY_LIMIT);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/economy/' + company + '/transaction', {
        method: 'POST',
        body: { kind, amount, description, operationKey: key },
      });
      setKey(crypto.randomUUID());
      setAmount('');
      setDescription('');
      await onChange();
      notify('Transaction recorded.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function assign(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api('/tasks', {
        method: 'POST',
        body: { companyId: company, assigneeId: assignee, title, detail, taskType, operationKey: taskKey },
      });
      setTaskKey(crypto.randomUUID());
      setTitle('');
      setDetail('');
      await onChange();
      notify('Task assigned.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(id) {
    if (busy) return;
    setBusy(true);
    try {
      await api('/tasks/' + id + '/cancel', { method: 'POST', body: {} });
      await onChange();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader title="Bank" back={onBack} />
      <div className="finance-total">
        <p>Group balance</p>
        <h2>{usd(cash)}</h2>
      </div>
      <div className="finance-stats">
        <div>
          <span>Money in</span>
          <h3>{usd(revenue)}</h3>
        </div>
        <div>
          <span>Money out</span>
          <h3>{usd(expenses)}</h3>
        </div>
      </div>
      <div className="content-section">
        <h3>Recent activity</h3>
        {recent.map(j => (
          <div className="finance-company" key={j.id}>
            <div>
              <div>
                <b>{j.description}</b>
                <small>
                  {j.company_name} · {j.actor} · {shortDate(j.effective_at)}
                </small>
              </div>
            </div>
            <strong>
              {j.credit === 'cash' ? '−' : '+'}
              {usd(j.amount)}
            </strong>
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Accounts</h3>
        {state.companies.map(c => (
          <div className="finance-company" key={c.id}>
            <div>
              <div>
                <b>{c.name}</b>
              </div>
            </div>
            <strong>{usd(c.cash)}</strong>
          </div>
        ))}
      </div>
      <CorporateFinance state={state} notify={notify} onChange={onChange} />
      <div className="content-section">
        <h3>Financial statements</h3>
        {(state.financialStatements || []).map(s => (
          <div className="detail-section" key={s.companyId}>
            <b>{s.companyName}</b>
            <p>
              Assets {usd(s.assets)} · Liabilities {usd(s.liabilities)} · Equity {usd(s.equity)}
            </p>
            <p>
              Revenue {usd(s.revenue)} · Expenses {usd(s.expenses)} · Net income {usd(s.netIncome)}
            </p>
            <p>
              Cash {usd(s.cash)} · Receivables {usd(s.receivables)} · Inventory {usd(s.inventory)} · Fixed
              assets {usd(s.fixedAssets)} · Investments {usd(s.investments)}
            </p>
            <p>
              Payables {usd(s.payables)} · Tax payable {usd(s.taxPayable)} · Loans {usd(s.loansPayable)} ·
              Accrued interest {usd(s.interestPayable || 0)}
            </p>
          </div>
        ))}
      </div>
      <Collapsible title="New transaction" description="Record money in or out of a company">
        <form className="form-card" aria-busy={busy} onSubmit={submit}>
          <h3>New transaction</h3>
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
            Type
            <select value={kind} onChange={e => setKind(e.target.value)}>
              <option value="expense">Expense</option>
              <option value="sale">Customer receipt</option>
              <option value="capital">Capital contribution</option>
            </select>
          </label>
          <label>
            Amount (USD)
            <input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          <label>
            Description
            <input required value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !company}>
            Record transaction
          </button>
        </form>
      </Collapsible>
      <Collapsible title="Delegate a company task" description="Give an executive work to do">
        <form className="form-card" aria-busy={busy} onSubmit={assign}>
          <h3>Delegate a company task</h3>
          <label>
            Task type
            <select value={taskType} onChange={e => setTaskType(e.target.value)}>
              <option value="general">General instruction (tracked)</option>
              <option value="financial-review">Financial review</option>
              <option value="contract-review">Contract review</option>
              <option value="investigation-review">Investigation review</option>
              <option value="employee-review">Employee review</option>
              <option value="portfolio-review">Portfolio review</option>
              <option value="meeting-preparation">Meeting preparation</option>
              <option value="prepare-briefing">Prepare executive briefing</option>
            </select>
          </label>
          <label>
            Executive
            <select required value={assignee} onChange={e => setAssignee(e.target.value)}>
              <option value="">Choose executive</option>
              {state.contacts
                .filter(c => c.kind === 'internal')
                .map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Title
            <input required value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label>
            Instructions
            <textarea required value={detail} onChange={e => setDetail(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !assignee}>
            Assign task
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Delegated tasks</h3>
        {(state.economy?.tasks || []).map(t => (
          <div className="detail-section" key={t.id}>
            <b>{t.title}</b>
            <p>
              {t.assignee_name} · {t.status}
            </p>
            <p>{t.detail}</p>
            {t.outcome && <p>{t.outcome}</p>}
            {t.status === 'assigned' && (
              <button disabled={busy} onClick={() => cancel(t.id)}>
                Cancel task
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
