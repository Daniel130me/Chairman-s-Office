import {X} from 'lucide-react';
import {useDialogFocus} from '../ui/useDialogFocus.js';
import {appDefinition} from '../apps/registry.js';
import {previewText} from '../rich-text.mjs';
import {AppGlyph} from './AppGlyph.jsx';
import styles from './shell.module.css';

/**
 * Recent apps: one card per recently opened app. Tap to return, close one, or close all.
 * onOpen gets the card's preview, so the app can grow out of it (see shell/motion.js).
 * `summaries` maps app id to its one-line state (see recentAppSummaries).
 */
export function RecentApps({recents,summaries,onOpen,onCloseApp,onCloseAll,onDismiss}){
  const dialog=useDialogFocus(onDismiss);
  return <div ref={dialog} tabIndex={-1} className={styles.recents} role="dialog" aria-modal="true" aria-label="Recent apps">
    {recents.length?<div className={styles.recentsTrack}>
      {recents.map(id=>{
        const app=appDefinition(id),summary=previewText(summaries[id]||'');
        return <div key={id} className={styles.recentCard}>
          <span className={styles.recentLabel}><AppGlyph id={id} size="recent"/>{app.name}</span>
          <button type="button" className={styles.recentPreview} onClick={event=>onOpen(id,event.currentTarget)} aria-label={`Open ${app.name}`}>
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
