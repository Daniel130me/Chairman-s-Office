import { Building2 } from 'lucide-react';
import { usd } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { companyMark } from '../../ui/format.js';

// The group at a glance, as a real holding-company report shows it: totals first, then
// each company's value, cash, profit so far, sales pace and headcount. Figures are the
// same live ones Finance uses (lib/company-valuation.mjs via the economy snapshot).
const amount = value => Number(value) || 0;

export function Portfolio({ state, onBack }) {
  const staff = (state.employees || []).filter(e => e.status === 'active');
  const headcount = id => staff.filter(e => e.company_id === id).length;
  const total = key => state.companies.reduce((sum, c) => sum + amount(c[key]), 0);
  const groupProfit = total('revenue') - total('expenses');
  return (
    <>
      <AppHeader title="Portfolio" back={onBack} subtitle={`${state.companies.length} businesses in your group`} />
      <div className="portfolio-hero">
        <Building2 size={36} />
        <h2>{state.world.name}</h2>
        <p>
          {state.world.region} · {state.world.sectors.join(' · ')}
        </p>
        <div className="company-metrics">
          <span>
            Group value <b>{usd(total('valuation'))}</b>
          </span>
          <span>
            Cash <b>{usd(total('cash'))}</b>
          </span>
          <span>
            Profit recorded <b>{usd(groupProfit)}</b>
          </span>
          <span>
            Staff <b>{staff.length}</b>
          </span>
        </div>
      </div>
      <div className="content-section">
        <h3>Group companies</h3>
        {state.companies.map(c => {
          const profit = amount(c.revenue) - amount(c.expenses);
          return (
            <div key={c.id} className="company-card">
              <div className="company-logo" aria-hidden="true">
                {companyMark(c.name, state.world.name)}
              </div>
              <div>
                <h4>{c.name}</h4>
                <p>{c.sector}</p>
                <div className="company-metrics">
                  <span>
                    Estimated valuation <b>{usd(c.valuation)}</b>
                  </span>
                  <span>
                    Cash <b>{usd(c.cash)}</b>
                  </span>
                  <span>
                    Recorded revenue <b>{usd(c.revenue)}</b>
                  </span>
                  <span>
                    Profit recorded <b>{usd(profit)}</b>
                  </span>
                  {c.sales_pace != null && (
                    <span>
                      Yearly sales pace <b>{usd(c.sales_pace)}</b>
                    </span>
                  )}
                  <span>
                    Staff <b>{headcount(c.id)}</b>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
