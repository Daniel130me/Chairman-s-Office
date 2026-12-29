import {BellOff} from 'lucide-react';
import styles from './shell.module.css';

/** Shown on the home screen until this device can receive calls and alerts while the app is closed. */
export function NotificationSetupCard({setup,busy,onEnable}){
  const message=setup.permission==='denied'
    ?'Allow notifications in your browser or installed-app settings, then refresh this screen.'
    :setup.configured===false
      // The technical reason is logged by App.jsx; the player sees phone wording only.
      ?'Alerts aren’t available on this phone yet. Check back later.'
      :setup.error||'Turn on alerts so calls, messages and urgent business reach you while the app is closed.';
  // When the phone itself blocks alerts, a button that can't work would only frustrate.
  const canEnable=setup.configured!==false&&setup.permission!=='denied';
  return <div className={styles.setupCard} role="status">
    <span className={styles.setupIcon} aria-hidden="true"><BellOff size={18}/></span>
    <span className={styles.setupText}>
      <span className={styles.setupTitle}>Calls and alerts are off on this phone</span>
      <span className={styles.setupNote}>{message}</span>
    </span>
    {canEnable&&<button type="button" className={styles.setupButton} disabled={busy} onClick={onEnable}>{busy?'Turning on…':'Turn on'}</button>}
  </div>;
}
