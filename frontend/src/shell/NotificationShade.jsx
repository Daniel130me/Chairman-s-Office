import {Wifi,WifiOff,Signal,Moon,LockKeyhole,Settings as SettingsIcon,ChevronRight} from 'lucide-react';
import {useDialogFocus} from '../ui/useDialogFocus.js';
import {NotificationCard} from './NotificationCard.jsx';
import styles from './shell.module.css';

/**
 * Pull-down shade: quick tiles that do something real, then every notification.
 * Quiet hours is the office's existing quiet-hours setting, not a cosmetic switch.
 */
export function NotificationShade({dateLabel,network,quietHours,notifications,now,onClose,onOpenNotification,onToggleQuietHours,onLock,onOpenSettings,onOpenHistory}){
  const dialog=useDialogFocus(onClose);
  return <div ref={dialog} tabIndex={-1} className={styles.shade} role="dialog" aria-modal="true" aria-label="Notifications and quick settings">
    <div className={styles.shadeHeader}>
      <h2 className={styles.shadeDate}>{dateLabel}</h2>
      <div className={styles.shadeHeaderActions}>
        <button type="button" className={styles.iconButton} onClick={onOpenSettings} aria-label="Settings"><SettingsIcon size={20}/></button>
        <button type="button" className={styles.textButton} onClick={onClose}>Close</button>
      </div>
    </div>
    <div className={styles.tiles}>
      <span className={styles.tile+' '+styles.tileStatic+(network.online?' '+styles.tileOn:'')} role="img" aria-label={network.online?'Connected':'Offline'}>{!network.online?<WifiOff size={20}/>:network.type==='wifi'?<Wifi size={20}/>:<Signal size={20}/>}</span>
      <button type="button" className={styles.tile+(quietHours.enabled?' '+styles.tileOn:'')} aria-pressed={quietHours.enabled} aria-label="Quiet hours" onClick={onToggleQuietHours} disabled={quietHours.saving}><Moon size={20}/></button>
      <button type="button" className={styles.tile} aria-label="Lock phone" onClick={onLock}><LockKeyhole size={20}/></button>
    </div>
    {quietHours.enabled&&<div className={styles.shadeBanner}><Moon size={18} aria-hidden="true"/><span>{quietHours.start&&quietHours.end?`Quiet hours ${quietHours.start}–${quietHours.end}. `:'Quiet hours are on. '}Unscheduled calls wait until they end.</span></div>}
    <div className={styles.shadeList}>
      {notifications.length?notifications.map(n=><NotificationCard key={n.id} notification={n} now={now} onOpen={onOpenNotification}/>):<p className={styles.shadeEmpty}>No new notifications</p>}
      <button type="button" className={styles.historyLink} onClick={onOpenHistory}>Notification history<ChevronRight size={18} aria-hidden="true"/></button>
    </div>
  </div>;
}
