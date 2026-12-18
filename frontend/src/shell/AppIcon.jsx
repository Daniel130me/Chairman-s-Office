import {appDefinition} from '../apps/registry.js';
import styles from './shell.module.css';

/** A home-screen or drawer app icon with its short name and an optional unread badge. */
export function AppIcon({id,badge=0,label,onOpen}){
  const app=appDefinition(id);
  const Icon=app.icon;
  const name=label||app.short;
  const badgeText=badge>99?'99+':String(badge);
  return <button type="button" className={styles.app} onClick={()=>onOpen(id)} aria-label={badge>0?`${app.name}, ${badge} waiting`:app.name}>
    <span className={styles.appIcon} style={{background:app.color,color:app.glyph||'#ffffff'}} aria-hidden="true"><Icon size={26} strokeWidth={2.1}/></span>
    <span className={styles.appLabel} aria-hidden="true">{name}</span>
    {badge>0&&<span className={styles.badge} aria-hidden="true">{badgeText}</span>}
  </button>;
}
