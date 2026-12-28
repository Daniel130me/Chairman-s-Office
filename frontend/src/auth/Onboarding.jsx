import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { api } from '../api.js';
import { Avatar } from '../ui/Avatar.jsx';
import { Primary } from '../ui/Primary.jsx';
export function Onboarding({ user, onDone, notify }) {
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [info, setInfo] = useState({
      name: 'Aurelius Holdings',
      region: 'Lagos, Nigeria',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos',
      sectors: ['Technology', 'Finance', 'Infrastructure'],
      chief: 'Amara Okafor',
      style: 'balanced',
    });
  const sectors = [
    'Technology',
    'Banking & Finance',
    'Infrastructure',
    'Energy',
    'Real Estate',
    'Aviation',
    'Manufacturing',
    'Media',
    'Healthcare',
    'Logistics',
    'Hospitality',
    'Agriculture',
  ];
  const steps = ['Your new life', 'Build your empire', 'Leadership style', 'Meet your chief of staff'];
  async function finish() {
    setBusy(true);
    try {
      await api('/world', { method: 'POST', body: info });
      await onDone();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="onboarding">
      <div className="onboard-inner">
        <div className="onboard-brand">
          <span>CO</span>
          <p>CHAIRMAN'S OFFICE</p>
        </div>
        <div className="onboard-progress">
          {steps.map((s, i) => (
            <span key={s} className={i <= step ? 'selected' : ''} />
          ))}
        </div>
        {step === 0 ? (
          <div className="onboard-step">
            <div className="onboard-eyebrow">A PRIVATE INVITATION</div>
            <h1>
              Good evening,
              <br />
              <em>Chairman {user.name.split(' ')[0]}.</em>
            </h1>
            <p>
              Beyond these doors is an entire business world: companies to lead, people to trust, rivals to
              challenge and decisions whose consequences will follow you.
            </p>
            <div className="onboard-image">
              <div className="onboard-orb" />
              <span>THE OFFICE IS READY</span>
            </div>
          </div>
        ) : step === 1 ? (
          <div className="onboard-step">
            <div className="onboard-eyebrow">ESTABLISH YOUR LEGACY</div>
            <h1>
              Every empire
              <br />
              has a beginning.
            </h1>
            <label>
              Holding company
              <input
                required
                maxLength={160}
                value={info.name}
                onChange={e => setInfo({ ...info, name: e.target.value })}
              />
            </label>
            <label>
              Headquarters
              <input
                required
                value={info.region}
                onChange={e => setInfo({ ...info, region: e.target.value })}
              />
            </label>
            <label>
              Time zone
              <input
                required
                value={info.timezone}
                onChange={e => setInfo({ ...info, timezone: e.target.value })}
              />
            </label>
            <span className="field-title">Your industries</span>
            <div className="chips">
              {sectors.map(s => (
                <button
                  key={s}
                  className={info.sectors.includes(s) ? 'selected' : ''}
                  onClick={() =>
                    setInfo(x => ({
                      ...x,
                      sectors: x.sectors.includes(s)
                        ? x.sectors.filter(k => k !== s)
                        : x.sectors.length < 6
                          ? [...x.sectors, s]
                          : x.sectors,
                    }))
                  }
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : step === 2 ? (
          <div className="onboard-step">
            <div className="onboard-eyebrow">YOUR PHILOSOPHY</div>
            <h1>
              What kind of
              <br />
              Chairman are you?
            </h1>
            <div className="style-options">
              {[
                [
                  'balanced',
                  'The disciplined strategist',
                  'Measured growth, financial control and long-term influence.',
                ],
                [
                  'aggressive',
                  'The ambitious dealmaker',
                  'High-stakes expansion, fierce competition and faster decisions.',
                ],
                [
                  'legacy',
                  'The legacy builder',
                  'Stewardship, reputation, governance and generational impact.',
                ],
                [
                  'disruptive',
                  'The visionary',
                  'Technology, change, breakthrough ideas and bold disruption.',
                ],
              ].map(x => (
                <button
                  key={x[0]}
                  className={info.style === x[0] ? 'chosen' : ''}
                  onClick={() => setInfo({ ...info, style: x[0] })}
                >
                  <b>{x[1]}</b>
                  <small>{x[2]}</small>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="onboard-step">
            <div className="onboard-eyebrow">YOUR PRIVATE OFFICE</div>
            <h1>
              Someone is
              <br />
              waiting for you.
            </h1>
            <div className="chief-intro">
              <Avatar name={info.chief} size={86} />
              <h2>{info.chief}</h2>
              <p>Chief of Staff</p>
              <blockquote>
                “Chairman, your schedule is prepared. Your executive team has been briefed, and several
                matters require your attention. I'll be your first point of contact.”
              </blockquote>
            </div>
            <label>
              Personalize your chief of staff's name
              <input
                required
                maxLength={100}
                value={info.chief}
                onChange={e => setInfo({ ...info, chief: e.target.value })}
              />
            </label>
          </div>
        )}
        <div className="onboard-controls">
          {step > 0 && (
            <button className="back-link" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <Primary
            disabled={
              busy ||
              (step >= 1 &&
                (!info.name.trim() ||
                  !info.region.trim() ||
                  !info.timezone.trim() ||
                  !info.sectors.length)) ||
              (step === 3 && !info.chief.trim())
            }
            onClick={() => (step === 3 ? finish() : setStep(step + 1))}
          >
            {busy ? 'Establishing your world…' : step === 3 ? 'Enter Chairman’s Office' : 'Continue'}{' '}
            <ChevronRight size={18} />
          </Primary>
        </div>
      </div>
    </div>
  );
}
