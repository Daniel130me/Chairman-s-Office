import {appDefinition} from '../apps/registry.js';
import {AppGlyph} from './AppGlyph.jsx';
import styles from './shell.module.css';

/** A home-screen or drawer app icon with its short name and an optional unread badge. */
export function AppIcon({id,badge=0,label,onOpen}){
  const app=appDefinition(id);
  const name=label||app.short;
  const badgeText=badge>99?'99+':String(badge);
  return <button type="button" className={styles.app} onClick={()=>onOpen(id)} aria-label={badge>0?`${app.name}, ${badge} waiting`:app.name}>
    <AppGlyph id={id}/>
    <span className={styles.appLabel} aria-hidden="true">{name}</span>
    {badge>0&&<span className={styles.badge} aria-hidden="true">{badgeText}</span>}
  </button>;
}
