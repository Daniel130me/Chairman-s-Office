import {ChevronDown,Plus} from 'lucide-react';

/**
 * A card that opens to reveal a form or a long panel, so an app leads with what
 * the Chairman reads (balances, cases, requests) and keeps "create" forms one tap
 * away, as a Samsung app keeps them behind a button. Built on <details>, so it
 * works without JavaScript state and keyboard and screen readers get it for free.
 *
 * @param {string} title         Row label, written as the action (e.g. "Open a case").
 * @param {string} description   Optional one-line hint under the title.
 * @param {Component} icon       Optional lucide icon for the row; defaults to a plus.
 * @param {boolean} defaultOpen  Start opened (for example when nothing else is on screen).
 */
export function Collapsible({title,description,icon:Icon=Plus,defaultOpen=false,children}){
  return <details className="collapsible" open={defaultOpen||undefined}>
    <summary className="collapsible-summary">
      <span className="collapsible-icon" aria-hidden="true"><Icon size={20}/></span>
      <span className="collapsible-text">
        <b>{title}</b>
        {description&&<small>{description}</small>}
      </span>
      <ChevronDown className="collapsible-chevron" size={20} aria-hidden="true"/>
    </summary>
    <div className="collapsible-body">{children}</div>
  </details>;
}
