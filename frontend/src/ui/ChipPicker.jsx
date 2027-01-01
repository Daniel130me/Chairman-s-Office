import { useId, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Avatar } from './Avatar.jsx';

/**
 * Pick one or more items the way a phone's recipient field does. What is chosen shows
 * as chips at the top, each with a remove button. Short lists offer every option as a
 * chip; long ones (people, documents) get a Find field whose suggestions show only while
 * it is in use, so a form with three pickers stays short. The field goes away once the
 * most allowed are chosen. Replaces <select multiple>, which
 * renders as a cramped list box on Android and needs a long press to pick more than one.
 *
 * @param {string} label                      Field label, e.g. "Cc".
 * @param {string} hint                       Optional small text after the label.
 * @param {Array<{id:string,label:string,sub?:string,person?:boolean}>} options
 *                                            person: show the option with an avatar.
 * @param {string[]} value                    Chosen ids, in the order picked.
 * @param {(ids:string[])=>void} onChange
 * @param {number} max                        Most that can be chosen (further picks do nothing).
 * @param {number} listFrom                   From this many options, use Find and a list, not chips.
 * @param {string} placeholder                The Find field's prompt, e.g. "Find someone".
 */
export function ChipPicker({ label, hint, options, value, onChange, max = Infinity, listFrom = LIST_FROM, placeholder = 'Find' }) {
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const chosen = new Set(value);
  const full = value.length >= max;
  const add = id => !chosen.has(id) && !full && onChange([...value, id]);
  const remove = id => onChange(value.filter(v => v !== id));
  const byId = new Map(options.map(o => [o.id, o]));
  // An id no longer among the options (say, a person who has left) is dropped from view.
  const picked = value.map(id => byId.get(id)).filter(Boolean);

  // Short lists: every option is a chip that toggles, as a phone's filter chips do.
  if (options.length < listFrom)
    return (
      <div className="chip-picker" role="group" aria-labelledby={labelId}>
        <p className="field-title" id={labelId}>
          {label} {hint && <small>{hint}</small>}
        </p>
        <div className="chips">
          {options.map(o => {
            const on = chosen.has(o.id);
            return (
              <button
                type="button"
                key={o.id}
                aria-pressed={on}
                className={on ? 'selected' : ''}
                disabled={!on && full}
                onClick={() => (on ? remove(o.id) : add(o.id))}
              >
                {on && <Check size={15} aria-hidden="true" />}
                <span>{o.label}</span>
                {o.sub && <small>{o.sub}</small>}
              </button>
            );
          })}
        </div>
      </div>
    );

  const term = filter.trim().toLowerCase();
  const matches = options.filter(o => !chosen.has(o.id) && (!term || (o.label + ' ' + (o.sub || '')).toLowerCase().includes(term)));
  return (
    <div className="chip-picker" role="group" aria-labelledby={labelId}>
      <p className="field-title" id={labelId}>
        {label} {hint && <small>{hint}</small>}
      </p>
      {picked.length > 0 && (
        <div className="picked-chips">
          {picked.map(o => (
            <span className="picked-chip" key={o.id}>
              {o.person && <Avatar name={o.label} size={PICKED_AVATAR} />}
              <span className="ellipsis">{o.label}</span>
              <button type="button" onClick={() => remove(o.id)} aria-label={'Remove ' + o.label}>
                <X size={16} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      {!full && (
        <>
          <div className="chip-filter">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              aria-label={'Find for ' + label}
              aria-expanded={open}
              placeholder={picked.length ? 'Add another' : placeholder}
              value={filter}
              onChange={e => setFilter(e.target.value)}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
            />
          </div>
          {open && (
            <div className="pick-list">
              {matches.map(o => (
                <button
                  type="button"
                  key={o.id}
                  className="pick-row"
                  // Keep the Find field focused through the tap, so the list stays open
                  // for the next pick instead of closing on blur before the click lands.
                  onPointerDown={e => e.preventDefault()}
                  onClick={() => {
                    add(o.id);
                    setFilter('');
                  }}
                >
                  {o.person && <Avatar name={o.label} size={ROW_AVATAR} />}
                  <span className="pick-row-copy">
                    <b>{o.label}</b>
                    {o.sub && <small>{o.sub}</small>}
                  </span>
                </button>
              ))}
              {!matches.length && <p className="subtle pick-empty">No match</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** From this many options a picker uses Find and a list; fewer fit on screen as chips. */
const LIST_FROM = 9;
/** Avatar sizes, in pixels, for a chosen chip and a list row. */
const PICKED_AVATAR = 28;
const ROW_AVATAR = 36;

/** People as picker options, by name (title as the small line). */
export const peopleOptions = people =>
  [...people].sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ id: p.id, label: p.name, sub: p.title, person: true }));
