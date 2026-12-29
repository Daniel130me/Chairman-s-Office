import { useState } from 'react';
import { api, usd, shortDate } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { useSheet, askText } from '../../ui/sheet/useSheet.js';
import { Collapsible } from '../../ui/Collapsible.jsx';
import { wealthSummary } from '../../shell/home-data.js';
function PersonalTransfer({ accounts, onChange, notify }) {
  const active = accounts.filter(a => a.status === 'active');
  const [from, setFrom] = useState(active[0]?.id || ''),
    [to, setTo] = useState(active[1]?.id || ''),
    [amount, setAmount] = useState(''),
    [description, setDescription] = useState(''),
    [busy, setBusy] = useState(false),
    [operation, setOperation] = useState(() => crypto.randomUUID());
  function change(setter, value) {
    setter(value);
    setOperation(crypto.randomUUID());
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !from || !to || from === to) return;
    setBusy(true);
    try {
      await api('/personal/transfers', {
        method: 'POST',
        body: { fromAccountId: from, toAccountId: to, amount, description, operationKey: operation },
      });
      setAmount('');
      setDescription('');
      setOperation(crypto.randomUUID());
      notify('Personal funds transferred.');
      await onChange();
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Collapsible title="Move money between your accounts" description="Transfer between personal accounts">
      <form className="form-card" aria-busy={busy} onSubmit={submit}>
        <h3>Transfer between personal accounts</h3>
        {active.length < 2 ? (
          <p>Create at least two active personal accounts to transfer funds.</p>
        ) : (
          <>
            <label>
              From
              <select required disabled={busy} value={from} onChange={e => change(setFrom, e.target.value)}>
                <option value="">Select account</option>
                {active.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {usd(a.balance)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              To
              <select required disabled={busy} value={to} onChange={e => change(setTo, e.target.value)}>
                <option value="">Select account</option>
                {active
                  .filter(a => a.id !== from)
                  .map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {usd(a.balance)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Amount (USD)
              <input
                required
                disabled={busy}
                inputMode="decimal"
                value={amount}
                onChange={e => change(setAmount, e.target.value)}
              />
            </label>
            <label>
              Purpose (optional)
              <input
                disabled={busy}
                value={description}
                onChange={e => change(setDescription, e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="primary-btn"
              disabled={busy || !from || !to || from === to || !amount}
            >
              Transfer funds
            </button>
            <p className="subtle">
              Transfers move cash between your own accounts and do not increase your net worth.
            </p>
          </>
        )}
      </form>
    </Collapsible>
  );
}
export function FamilyOffice({ state, onBack, onChange, notify }) {
  const { ask } = useSheet();
  const wealth = wealthSummary(state);
  const [accountName, setAccountName] = useState(''),
    [accountType, setAccountType] = useState('bank'),
    [opening, setOpening] = useState('0'),
    [account, setAccount] = useState(state.personalAccounts?.[0]?.id || ''),
    [direction, setDirection] = useState('debit'),
    [amount, setAmount] = useState(''),
    [description, setDescription] = useState(''),
    [assetName, setAssetName] = useState(''),
    [assetCategory, setAssetCategory] = useState('real-estate'),
    [assetCost, setAssetCost] = useState(''),
    [assetValue, setAssetValue] = useState(''),
    [investmentName, setInvestmentName] = useState(''),
    [assetClass, setAssetClass] = useState('equity'),
    [quantity, setQuantity] = useState('1'),
    [investmentCost, setInvestmentCost] = useState(''),
    [investmentValue, setInvestmentValue] = useState(''),
    [busy, setBusy] = useState(false);
  // The account list can change while the app is open; fall back to the first account so a
  // select never shows one account while an empty id is sent.
  const accountId = (state.personalAccounts || []).some(a => a.id === account)
    ? account
    : state.personalAccounts?.[0]?.id || '';
  const key = () => crypto.randomUUID();
  const accounts = state.personalAccounts || [],
    assets = state.personalAssets || [],
    investments = state.personalInvestments || [];
  async function post(url, body, message) {
    setBusy(true);
    try {
      await api(url, { method: 'POST', body });
      await onChange();
      notify(message);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function createAccount(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const r = await api('/personal/accounts', {
        method: 'POST',
        body: { name: accountName, type: accountType, openingBalance: opening, operationKey: key() },
      });
      setAccount(r.account.id);
      setAccountName('');
      setOpening('0');
      await onChange();
      notify('Personal account created.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function transact(e) {
    e.preventDefault();
    await post(
      '/personal/transactions',
      { accountId, direction, amount, description, operationKey: key() },
      'Personal transaction recorded.',
    );
    setAmount('');
    setDescription('');
  }
  async function buyAsset(e) {
    e.preventDefault();
    await post(
      '/personal/assets',
      {
        accountId,
        name: assetName,
        category: assetCategory,
        purchaseCost: assetCost,
        estimatedValue: assetValue || assetCost,
        operationKey: key(),
      },
      'Personal asset recorded and account debited.',
    );
    setAssetName('');
    setAssetCost('');
    setAssetValue('');
  }
  async function buyInvestment(e) {
    e.preventDefault();
    await post(
      '/personal/investments',
      {
        accountId,
        name: investmentName,
        assetClass,
        quantity,
        costBasis: investmentCost,
        currentValue: investmentValue || investmentCost,
        operationKey: key(),
      },
      'Investment recorded and account debited.',
    );
    setInvestmentName('');
    setInvestmentCost('');
    setInvestmentValue('');
  }
  async function borrow() {
    const answer = await ask({
      title: 'Borrow personally',
      fields: [
        { name: 'lender', label: 'Lender', required: true },
        { name: 'principal', label: 'Loan amount (USD)', type: 'money', required: true },
        { name: 'purpose', label: 'What is it for?', required: true },
      ],
      confirmLabel: 'Record loan',
    });
    if (!answer) return;
    const { lender, principal, purpose } = answer;
    await post(
      '/personal/debts',
      { accountId, lender, principal, purpose, operationKey: key() },
      'Personal borrowing and matching debt recorded.',
    );
  }
  async function repay(d) {
    const answer = await ask({
      title: 'Repay personal debt',
      fields: [
        {
          name: 'principal',
          label: 'Principal repaid (USD)',
          type: 'money',
          defaultValue: d.outstanding,
          required: true,
        },
        {
          name: 'interest',
          label: 'Interest actually paid (USD)',
          type: 'money',
          defaultValue: '0',
          required: true,
        },
      ],
      confirmLabel: 'Record payment',
    });
    if (!answer) return;
    const { principal, interest } = answer;
    await post(
      '/personal-debts/' + d.id + '/repay',
      { principal, interest, operationKey: key() },
      'Personal debt payment recorded.',
    );
  }
  return (
    <>
      <AppHeader
        title="Family Office"
        back={onBack}
      />
      {/* Headline matches the home screen's net worth widget (personal wealth plus your
          stakes in the group), so tapping the widget never lands on a different figure. */}
      <div className="finance-total">
        <p>Your net worth</p>
        <h2>{wealth.netWorth === null ? '—' : usd(wealth.netWorth)}</h2>
        <span>
          Personal {usd(state.personalNetWorth || 0)} · Company stakes {usd(wealth.companyStakes)}
        </span>
        <small>
          Cash {usd(state.personalCash || 0)} · Assets {usd(state.personalAssetValue || 0)} · Investments{' '}
          {usd(state.personalInvestmentValue || 0)} · Liabilities {usd(state.personalLiabilities || 0)}
        </small>
      </div>
      <div className="content-section">
        <h3>Personal accounts</h3>
        {accounts.map(a => (
          <div className="finance-company" key={a.id}>
            <div>
              <b>{a.name}</b>
              <small>
                {a.account_type} · {a.currency}
              </small>
            </div>
            <strong>{usd(a.balance)}</strong>
          </div>
        ))}
      </div>
      <Collapsible title="Add a personal account" description="Bank, brokerage or other holdings">
        <form className="form-card" aria-busy={busy} onSubmit={createAccount}>
          <h3>Add personal account</h3>
          <label>
            Name
            <input required value={accountName} onChange={e => setAccountName(e.target.value)} />
          </label>
          <label>
            Type
            <select value={accountType} onChange={e => setAccountType(e.target.value)}>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
              <option value="brokerage">Brokerage</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Opening balance (USD)
            <input inputMode="decimal" value={opening} onChange={e => setOpening(e.target.value)} />
          </label>
          <button type="submit" className="primary-btn" disabled={busy}>
            Create account
          </button>
        </form>
      </Collapsible>
      <PersonalTransfer accounts={accounts} onChange={onChange} notify={notify} />
      <Collapsible title="Record a personal transaction" description="Money in or out of your own accounts">
        <form className="form-card" aria-busy={busy} onSubmit={transact}>
          <h3>Record personal transaction</h3>
          <label>
            Account
            <select required value={accountId} onChange={e => setAccount(e.target.value)}>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Direction
            <select value={direction} onChange={e => setDirection(e.target.value)}>
              <option value="debit">Expense</option>
              <option value="credit">Income</option>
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
          <button type="submit" className="primary-btn" disabled={busy || !account}>
            Record transaction
          </button>
        </form>
      </Collapsible>
      <Collapsible title="Acquire a personal asset" description="Property, art, vehicles and more">
        <form className="form-card" aria-busy={busy} onSubmit={buyAsset}>
          <h3>Acquire personal asset</h3>
          <label>
            Payment account
            <select required value={accountId} onChange={e => setAccount(e.target.value)}>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Asset name
            <input required value={assetName} onChange={e => setAssetName(e.target.value)} />
          </label>
          <label>
            Category
            <select value={assetCategory} onChange={e => setAssetCategory(e.target.value)}>
              <option value="real-estate">Real estate</option>
              <option value="vehicle">Vehicle</option>
              <option value="aviation">Aviation</option>
              <option value="collectible">Collectible</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Purchase cost (USD)
            <input
              required
              inputMode="decimal"
              value={assetCost}
              onChange={e => setAssetCost(e.target.value)}
            />
          </label>
          <label>
            Estimated current value (USD)
            <input
              inputMode="decimal"
              value={assetValue}
              onChange={e => setAssetValue(e.target.value)}
              placeholder="Defaults to purchase cost"
            />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !account}>
            Record asset purchase
          </button>
        </form>
      </Collapsible>
      <Collapsible title="Make an investment" description="Shares, funds and other holdings">
        <form className="form-card" aria-busy={busy} onSubmit={buyInvestment}>
          <h3>Acquire investment</h3>
          <label>
            Payment account
            <select required value={accountId} onChange={e => setAccount(e.target.value)}>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Investment name
            <input required value={investmentName} onChange={e => setInvestmentName(e.target.value)} />
          </label>
          <label>
            Asset class
            <input required value={assetClass} onChange={e => setAssetClass(e.target.value)} />
          </label>
          <label>
            Units
            <input required inputMode="decimal" value={quantity} onChange={e => setQuantity(e.target.value)} />
          </label>
          <label>
            Cost basis (USD)
            <input
              required
              inputMode="decimal"
              value={investmentCost}
              onChange={e => setInvestmentCost(e.target.value)}
            />
          </label>
          <label>
            Current value (USD)
            <input
              inputMode="decimal"
              value={investmentValue}
              onChange={e => setInvestmentValue(e.target.value)}
              placeholder="Defaults to cost basis"
            />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !account}>
            Record investment
          </button>
        </form>
      </Collapsible>
      <div className="content-section">
        <h3>Personal liabilities</h3>
        <button disabled={busy || !account} onClick={borrow}>
          Record confirmed borrowing into selected account
        </button>
        {(state.personalDebts || []).map(d => (
          <div key={d.id} className="detail-section">
            <b>
              {d.lender} · {d.status}
            </b>
            <p>
              {d.purpose} · Outstanding {usd(d.outstanding)}
            </p>
            {d.status === 'active' && (
              <button disabled={busy} onClick={() => repay(d)}>
                Record repayment
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Asset upkeep history</h3>
        {(state.personalUpkeep || []).map(u => (
          <p key={u.id}>
            {u.asset_name} · {u.due_on} · {usd(u.amount)} · {u.status}
          </p>
        ))}
      </div>
      <div className="content-section">
        <h3>Personal assets</h3>
        {assets.map(x => (
          <div className="detail-section" key={x.id}>
            <b>{x.name}</b>
            <p>
              {x.category} · {x.status}
            </p>
            <p>
              Cost {usd(x.purchase_cost)} · Current estimate {usd(x.estimated_value)} · Monthly upkeep{' '}
              {usd(x.monthly_upkeep || 0)}
            </p>
            {x.status === 'owned' && (
              <button
                disabled={busy}
                onClick={async () => {
                  const amount = await askText(ask, {
                    title: 'Monthly upkeep',
                    label: 'Automatic monthly upkeep (USD)',
                    type: 'money',
                    defaultValue: x.monthly_upkeep || '0',
                    hint: 'Enter 0 to stop future charges.',
                  });
                  if (amount !== null)
                    await post(
                      '/personal-assets/' + x.id + '/upkeep',
                      { amount },
                      'Recurring upkeep settings updated.',
                    );
                }}
              >
                Configure upkeep
              </button>
            )}
            {x.status === 'owned' && (
              <>
                <button
                  disabled={busy}
                  onClick={async () => {
                    const v = await askText(ask, {
                      title: 'Update valuation',
                      label: 'New estimated value (USD)',
                      type: 'money',
                      defaultValue: x.estimated_value,
                    });
                    if (v)
                      await post('/personal/value/asset/' + x.id, { value: v }, 'Asset valuation updated.');
                  }}
                >
                  Update valuation
                </button>
                <button
                  disabled={busy}
                  onClick={async () => {
                    const v = await askText(ask, {
                      title: 'Sell asset',
                      label: 'Sale proceeds (USD)',
                      type: 'money',
                      confirmLabel: 'Record sale',
                    });
                    if (v)
                      await post('/personal/sell/asset/' + x.id, { proceeds: v }, 'Asset sale recorded.');
                  }}
                >
                  Sell asset
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Investments</h3>
        {investments.map(x => (
          <div className="detail-section" key={x.id}>
            <b>{x.name}</b>
            <p>
              {x.asset_class} · {x.risk_level} · {x.status}
            </p>
            <p>
              Cost {usd(x.cost_basis)} · Current estimate {usd(x.current_value)}
            </p>
            {x.status === 'active' && (
              <>
                <button
                  disabled={busy}
                  onClick={async () => {
                    const v = await askText(ask, {
                      title: 'Update valuation',
                      label: 'New estimated value (USD)',
                      type: 'money',
                      defaultValue: x.current_value,
                    });
                    if (v)
                      await post(
                        '/personal/value/investment/' + x.id,
                        { value: v },
                        'Investment valuation updated.',
                      );
                  }}
                >
                  Update valuation
                </button>
                <button
                  disabled={busy}
                  onClick={async () => {
                    const v = await askText(ask, {
                      title: 'Sell investment',
                      label: 'Sale proceeds (USD)',
                      type: 'money',
                      confirmLabel: 'Record sale',
                    });
                    if (v)
                      await post(
                        '/personal/sell/investment/' + x.id,
                        { proceeds: v },
                        'Investment sale recorded.',
                      );
                  }}
                >
                  Sell investment
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="content-section">
        <h3>Personal account activity</h3>
        {(state.personalTransactions || []).map(x => (
          <div className="finance-company" key={x.id}>
            <div>
              <b>{x.description}</b>
              <small>
                {x.account_name} · {shortDate(x.created_at)}
              </small>
            </div>
            <strong>
              {x.direction === 'credit' ? '+' : '−'}
              {usd(x.amount)}
            </strong>
          </div>
        ))}
      </div>
    </>
  );
}
