import { Building2 } from 'lucide-react';
import { usd } from '../../api.js';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { companyMark } from '../../ui/format.js';
export function Portfolio({ state, onBack }) {
  return (
    <>
      <AppHeader
        title="Portfolio"
        back={onBack}
        subtitle={`${state.companies.length} businesses in your group`}
      />
      <div className="portfolio-hero">
        <Building2 size={36} />
        <h2>{state.world.name}</h2>
        <p>
          {state.world.region} · {state.world.sectors.join(' · ')}
        </p>
      </div>
      <div className="content-section">
        <h3>Group companies</h3>
        {state.companies.map(c => (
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
                  Recorded revenue <b>{usd(c.revenue)}</b>
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
