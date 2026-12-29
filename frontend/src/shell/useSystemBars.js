import {useEffect,useState} from 'react';

// Which of the phone's system bars the app draws itself.
//
// - Inside the desktop phone frame (a computer or tablet browser) the app draws
//   both: the status bar and Android's three navigation buttons.
// - Installed full screen (the manifest asks for it through display_override),
//   the phone hides its own status bar, so the app draws one in its place. The
//   phone's own Back still works there, so navigation is a slim gesture handle.
// - In a normal browser tab or a standalone install the phone shows its own
//   status bar, and drawing a second one would stack two status bars.
//
// The frame width must match the frame's media query in style.css (Desktop section).
const FRAME_QUERY='(min-width: 650px)';
const FULL_SCREEN_QUERY='(display-mode: fullscreen)';

function readBars(){
  if(typeof window==='undefined')return {drawStatusBar:false,drawNavigationButtons:false};
  const framed=window.matchMedia(FRAME_QUERY).matches;
  const fullScreen=window.matchMedia(FULL_SCREEN_QUERY).matches;
  return {drawStatusBar:framed||fullScreen,drawNavigationButtons:framed};
}

export function useSystemBars(){
  const [bars,setBars]=useState(readBars);
  useEffect(()=>{
    const queries=[FRAME_QUERY,FULL_SCREEN_QUERY].map(query=>window.matchMedia(query));
    const update=()=>setBars(readBars());
    update();
    queries.forEach(query=>query.addEventListener('change',update));
    return()=>queries.forEach(query=>query.removeEventListener('change',update));
  },[]);
  return bars;
}
