import {useEffect,useState} from 'react';

// The app draws its own status bar only where the phone's real one is not visible:
// when installed in full screen, or inside the desktop phone frame. In a normal
// browser tab or an installed app that keeps the system bar, drawing a second one
// would stack two status bars on top of each other.
const DRAWN_STATUS_BAR_QUERY='(display-mode: fullscreen), (min-width: 650px)';

export function useDrawnStatusBar(){
  const [drawn,setDrawn]=useState(()=>typeof window!=='undefined'&&window.matchMedia(DRAWN_STATUS_BAR_QUERY).matches);
  useEffect(()=>{
    const query=window.matchMedia(DRAWN_STATUS_BAR_QUERY);
    const update=()=>setDrawn(query.matches);
    update();
    query.addEventListener('change',update);
    return()=>query.removeEventListener('change',update);
  },[]);
  return drawn;
}
