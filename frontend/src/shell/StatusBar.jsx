import {Wifi,WifiOff} from 'lucide-react';
import styles from './shell.module.css';

const SIGNAL_BAR_COUNT=4;

function SignalBars({bars}){
  return <svg aria-hidden="true" width="16" height="13" viewBox="0 0 16 13">
    {Array.from({length:SIGNAL_BAR_COUNT},(_,i)=><rect key={i} x={i*4.3} y={9-i*3} width="3" height={4+i*3} rx="1" fill="currentColor" opacity={i<bars?1:.35}/>)}
  </svg>;
}

function BatteryIcon({level,charging}){
  const fillWidth=Math.max(1,Math.round(17*level));
  return <svg aria-hidden="true" width="24" height="12" viewBox="0 0 24 12">
    <rect x=".75" y=".75" width="20.5" height="10.5" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".6"/>
    <rect x="2.5" y="2.5" width={fillWidth} height="7" rx="1.5" fill={charging?'#3ddc97':'currentColor'}/>
    <rect x="22" y="4" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".6"/>
  </svg>;
}

/**
 * The phone's status bar, drawn only where the real one is hidden (see useDrawnStatusBar).
 * Time, network and battery come from the device; nothing here is invented.
 * Tapping it opens the notification shade, as pulling down does on a phone.
 */
export function StatusBar({time,network,battery,onDark=true,onOpenShade}){
  const batteryPercent=battery?Math.round(battery.level*100):null;
  const networkLabel=!network.online?'Offline':network.type==='cellular'?'Mobile data':'Wi-Fi';
  return <button type="button" className={styles.statusBar+(onDark?'':' '+styles.statusBarLight)} onClick={onOpenShade} aria-label={`${time}. ${networkLabel}${batteryPercent!==null?`, battery ${batteryPercent}%`:''}. Open notifications`}>
    <span className={styles.statusLeft} aria-hidden="true">{time}</span>
    <span className={styles.statusRight} aria-hidden="true">
      {network.online?(network.type==='cellular'?<SignalBars bars={network.bars}/>:<Wifi size={15} strokeWidth={2.4}/>):<WifiOff size={15} strokeWidth={2.4}/>}
      {battery&&<><span className={styles.batteryText}>{batteryPercent}%</span><BatteryIcon level={battery.level} charging={battery.charging}/></>}
    </span>
  </button>;
}
