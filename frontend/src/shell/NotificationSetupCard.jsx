import styles from './shell.module.css';

/** Shown on the home screen until this device can receive calls and alerts while the app is closed. */
export function NotificationSetupCard({setup,busy,onEnable}){
  const message=setup.permission==='denied'
    ?'Allow notifications in your browser or installed-app settings, then refresh this screen.'
    :setup.configured===false
      ?'The notification service is not ready: '+(setup.configurationIssue||'server configuration unavailable')
      :setup.error||'Turn on alerts so calls, messages and urgent business reach you while the app is closed.';
  const blocked=busy||setup.configured===false||setup.permission==='denied';
  return <div className={styles.setupCard} role="status">
    <span className={styles.widgetTitle}>Calls and alerts are off on this phone</span>
    <span className={styles.widgetNote}>{message}</span>
    <button type="button" className={styles.setupButton} disabled={blocked} onClick={onEnable}>{busy?'Turning on…':'Turn on calls and alerts'}</button>
  </div>;
}
