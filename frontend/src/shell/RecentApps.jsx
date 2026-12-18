import {X} from 'lucide-react';
import {appDefinition} from '../apps/registry.js';
import {previewText} from '../rich-text.mjs';
import styles from './shell.module.css';

/** Recent apps: one card per recently opened app. Tap to return, close one, or close all. */
export function RecentApps({recents,summaryFor,onOpen,onCloseApp,onCloseAll,onDismiss}){
  return <div className={styles.recents} role="dialog" aria-modal="true" aria-label="Recent apps">
    {recents.length?<div className={styles.recentsTrack}>
      {recents.map(id=>{
        const app=appDefinition(id),Icon=app.icon,summary=previewText(summaryFor(id)||'');
        return <div key={id} className={styles.recentCard}>
          <span className={styles.recentLabel}><span className={styles.appIcon} style={{width:26,height:26,borderRadius:8,background:app.color,color:app.glyph||'#ffffff'}} aria-hidden="true"><Icon size={14}/></span>{app.name}</span>
          <button type="button" className={styles.recentPreview} onClick={()=>onOpen(id)} aria-label={`Open ${app.name}`}>
            <span className={styles.recentPreviewTitle}>{app.name}</span>
            {summary&&<span className={styles.recentPreviewLine}>{summary}</span>}
          </button>
          <button type="button" className={styles.recentClose} onClick={()=>onCloseApp(id)} aria-label={`Close ${app.name}`}><X size={16} aria-hidden="true"/></button>
        </div>;
      })}
    </div>:<div className={styles.recentsEmpty}>No recent apps</div>}
    <div className={styles.recentsFooter}>
      <button type="button" className={styles.pillButton} onClick={recents.length?onCloseAll:onDismiss}>{recents.length?'Close all':'Back'}</button>
    </div>
  </div>;
}
