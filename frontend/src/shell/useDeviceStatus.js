import {useEffect,useState} from 'react';

// Reads the real device's battery and network so the drawn status bar matches
// the phone in the player's hand.
//
// Non-standard APIs (flagged): navigator.getBattery() and navigator.connection
// exist only in Chromium browsers (Chrome, Samsung Internet, Edge). Elsewhere the
// battery is reported as unknown (null) and the status bar hides it rather than
// showing an invented level.

const BARS_BY_NETWORK_QUALITY = Object.freeze({'slow-2g':1,'2g':2,'3g':3,'4g':4});
const FULL_BARS = 4;

function readConnection(){
  const connection = typeof navigator !== 'undefined' ? navigator.connection : undefined;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  return {
    online,
    // 'wifi' | 'cellular' | other; unknown when the browser does not say.
    type: connection?.type || 'unknown',
    // Signal bars reflect measured network quality, not radio strength (not exposed to the web).
    bars: online ? (BARS_BY_NETWORK_QUALITY[connection?.effectiveType] ?? FULL_BARS) : 0
  };
}

export function useDeviceStatus(){
  const [network,setNetwork] = useState(readConnection);
  const [battery,setBattery] = useState(null); // {level: 0..1, charging: boolean} | null

  useEffect(()=>{
    const update = () => setNetwork(readConnection());
    const connection = navigator.connection;
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    connection?.addEventListener?.('change',update);
    return ()=>{
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
      connection?.removeEventListener?.('change',update);
    };
  },[]);

  useEffect(()=>{
    if(typeof navigator.getBattery !== 'function') return undefined;
    let manager = null, cancelled = false;
    const update = () => { if(!cancelled && manager) setBattery({level:manager.level,charging:manager.charging}); };
    navigator.getBattery().then(result=>{
      if(cancelled) return;
      manager = result;
      update();
      manager.addEventListener('levelchange',update);
      manager.addEventListener('chargingchange',update);
    }).catch(()=>{ /* Battery access refused: keep it hidden. */ });
    return ()=>{
      cancelled = true;
      manager?.removeEventListener('levelchange',update);
      manager?.removeEventListener('chargingchange',update);
    };
  },[]);

  return {network,battery};
}
