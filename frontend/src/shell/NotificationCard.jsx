import {appDefinition} from '../apps/registry.js';
import {shortAge} from './home-data.js';
import styles from './shell.module.css';

/** One notification as it appears on the lock screen and in the shade. */
export function NotificationCard({notification,now,onOpen}){
  const app=appDefinition(notification.app);
  const Icon=app.icon;
  return <button type="button" className={styles.notification} onClick={()=>onOpen(notification)}>
    <span className={styles.appIcon} style={{width:34,height:34,borderRadius:11,background:app.color,color:app.glyph||'#ffffff'}} aria-hidden="true"><Icon size={17} strokeWidth={2.2}/></span>
    <span className={styles.notificationText}>
      <span className={styles.notificationHead}><span>{app.name}</span><span>{shortAge(notification.at,now)}</span></span>
      <span className={styles.notificationTitle}>{notification.title}</span>
      {notification.body&&<span className={styles.notificationBody}>{notification.body}</span>}
    </span>
  </button>;
}
