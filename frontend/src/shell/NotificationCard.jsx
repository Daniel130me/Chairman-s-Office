import {appDefinition} from '../apps/registry.js';
import {shortAge} from './home-data.js';
import {AppGlyph} from './AppGlyph.jsx';
import styles from './shell.module.css';

/** One notification as it appears on the lock screen and in the shade. */
export function NotificationCard({notification,now,onOpen}){
  const app=appDefinition(notification.app);
  return <button type="button" className={styles.notification} onClick={()=>onOpen(notification)}>
    <AppGlyph id={notification.app} size="notification"/>
    <span className={styles.notificationText}>
      <span className={styles.notificationHead}><span>{app.name}</span><span>{shortAge(notification.at,now)}</span></span>
      <span className={styles.notificationTitle}>{notification.title}</span>
      {notification.body&&<span className={styles.notificationBody}>{notification.body}</span>}
    </span>
  </button>;
}
