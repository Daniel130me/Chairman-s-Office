import {ChevronUp} from 'lucide-react';
import {NotificationCard} from './NotificationCard.jsx';
import {useVerticalSwipe} from './useSwipe.js';
import styles from './shell.module.css';

const LOCK_NOTIFICATION_LIMIT=4;

/** Lock screen: clock, weather and the latest notifications. Swipe up (or press the button) to unlock. */
export function LockScreen({time,dateLabel,weather,notifications,now,onUnlock,onOpenNotification}){
  const swipe=useVerticalSwipe({onSwipeUp:onUnlock});
  return <div className={styles.lock} data-screen="" {...swipe}>
    <div className={styles.lockClockBlock}>
      <span className={styles.lockDate}>{dateLabel}</span>
      <h1 className={styles.lockClock}>{time}</h1>
      {weather&&<span className={styles.lockWeather}>{[weather.place,weather.temperature+'°',weather.condition].filter(Boolean).join(' · ')}</span>}
    </div>
    <div className={styles.notificationStack} aria-label="Notifications">
      {notifications.slice(0,LOCK_NOTIFICATION_LIMIT).map(n=><NotificationCard key={n.id} notification={n} now={now} onOpen={item=>{onUnlock();onOpenNotification(item);}}/>)}
    </div>
    <div className={styles.lockFooter}>
      <button type="button" className={styles.unlockButton} onClick={onUnlock}><ChevronUp size={18} aria-hidden="true"/>Swipe up to unlock</button>
    </div>
  </div>;
}
