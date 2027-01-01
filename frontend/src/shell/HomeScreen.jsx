import {useRef} from 'react';
import {CloudSun,ChevronUp} from 'lucide-react';
import {usd} from '../api.js';
import {AppIcon} from './AppIcon.jsx';
import {HOME_APPS,DOCK_APPS,agendaTimeLabel} from './home-data.js';
import {useVerticalSwipe} from './useSwipe.js';
import {useFittingRows} from './useFittingRows.js';
import styles from './shell.module.css';

/**
 * Home screen: clock and weather, two widgets (wealth and what's next), the
 * pinned apps and the dock. Swipe up for all apps, swipe down for notifications.
 * `notice` is an optional card shown above the apps (for example, turning on alerts).
 * Only whole rows of apps are shown; the rest are in All apps (see useFittingRows).
 * `chiefLabel` is the short name under the Chief of Staff's dock icon.
 */
export function HomeScreen({time,dateLabel,weather,wealth,nextItem,meetingRequests=0,badges,chiefLabel,notice,onOpenApp,onOpenNext,onOpenDrawer,onOpenShade}){
  const swipe=useVerticalSwipe({onSwipeUp:onOpenDrawer,onSwipeDown:onOpenShade});
  const gridRef=useRef(null);
  const shownApps=useFittingRows(gridRef,HOME_APPS.length);
  return <div className={styles.home} data-screen="" {...swipe}>
    {/* Everything above the dock. It gives up space first (see shell.module.css),
        so the dock and All apps are never pushed under the navigation bar. */}
    <div className={styles.homeMain}>
      <div className={styles.homeTop}>
        <div>
          <h1 className={styles.homeClock}>{time}</h1>
          <span className={styles.homeDate}>{dateLabel}</span>
        </div>
        {weather&&<span className={styles.homeWeather}><CloudSun size={18} aria-hidden="true"/>{[weather.place,weather.temperature+'°'].filter(Boolean).join(' ')}</span>}
      </div>
      <div className={styles.widgets}>
        <button type="button" className={styles.widget} onClick={()=>onOpenApp('family')}>
          <span className={styles.widgetLabel}>Your net worth</span>
          <span className={styles.widgetFigure}>{wealth.netWorth===null?'—':usd(wealth.netWorth)}</span>
          <span className={styles.widgetNote}>Companies hold {usd(wealth.companyCash)}</span>
        </button>
        <button type="button" className={styles.widget} onClick={nextItem?onOpenNext:()=>onOpenApp('calendar')}>
          <span className={styles.widgetLabel}>{nextItem?(nextItem.live?'Now · Boardroom':'Next · '+agendaTimeLabel(nextItem.startsAt)):'Calendar'}</span>
          <span className={styles.widgetTitle}>{nextItem?nextItem.title:meetingRequests>0?meetingRequests+(meetingRequests===1?' meeting request':' meeting requests'):'Nothing scheduled'}</span>
        </button>
      </div>
      {notice}
      <div className={styles.appGrid} ref={gridRef}>
        {HOME_APPS.slice(0,shownApps).map(id=><AppIcon key={id} id={id} badge={badges[id]||0} onOpen={onOpenApp}/>)}
      </div>
    </div>
    <div className={styles.homeFooter}>
      <button type="button" className={styles.allApps} onClick={onOpenDrawer}><ChevronUp size={16} aria-hidden="true"/>All apps</button>
      <div className={styles.dock}>
        {DOCK_APPS.map(id=><AppIcon key={id} id={id} badge={badges[id]||0} label={id==='assistant'?chiefLabel:undefined} onOpen={onOpenApp}/>)}
      </div>
    </div>
  </div>;
}
