import {useEffect,useState} from 'react';

// The app draws its own status bar only where the phone's real one is not shown:
// installed full screen (the manifest asks for it through display_override), or
// inside the desktop phone frame. In a normal browser tab or a standalone install
// the phone keeps its own status bar, and drawing a second one would stack two
// status bars on top of each other.
//
// The frame width must match the frame's media query in style.css (Desktop section).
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
