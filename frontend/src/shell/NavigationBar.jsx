import {useEffect,useRef} from 'react';
import {ChevronLeft} from 'lucide-react';
import styles from './shell.module.css';

// Gesture handle timings and distances, as on a phone with gesture navigation:
// swipe up for Home, swipe up and hold for Recent apps.
const SWIPE_UP_PX=24;        // shorter upward drags count as a tap
const HOLD_FOR_RECENTS_MS=350; // stillness at the end of a swipe that means "hold"
const STILL_PX=6;            // movement smaller than this doesn't end the hold

/**
 * The phone's navigation.
 *
 * Inside the desktop phone frame it draws Android's three buttons: Recent apps,
 * Home, Back. On a real phone the device has its own Back (button or gesture,
 * connected through useSystemBack), so drawing three more buttons above the
 * phone's own looked like a second phone inside the first. There it is a slim
 * gesture handle instead: tap or swipe up for Home, swipe up and hold for Recent
 * apps. The three buttons stay in the page for screen readers, and show in place
 * of the handle while a keyboard is on them.
 */
export function NavigationBar({gestures=false,onWallpaper,onRecents,onHome,onBack}){
  const tone=onWallpaper?styles.navigationOnWallpaper:styles.navigationOnApp;
  const buttons=<>
    <button type="button" className={styles.navButton} onClick={onRecents} aria-label="Recent apps">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M8 6v12M12 6v12M16 6v12"/></svg>
    </button>
    <button type="button" className={styles.navButton} onClick={onHome} aria-label="Home"><span className={styles.homeGlyph}/></button>
    <button type="button" className={styles.navButton} onClick={onBack} aria-label="Back"><ChevronLeft size={24}/></button>
  </>;
  if(!gestures)return <nav className={styles.navigationBar+' '+tone} aria-label="Phone navigation">{buttons}</nav>;
  return <nav className={styles.gestureBar+' '+tone} aria-label="Phone navigation">
    <GestureHandle onHome={onHome} onRecents={onRecents}/>
    <div className={styles.gestureButtons}>{buttons}</div>
  </nav>;
}

/** The handle itself: reads one pointer gesture and turns it into Home or Recent apps. */
function GestureHandle({onHome,onRecents}){
  const handlers=useRef({onHome,onRecents});
  handlers.current={onHome,onRecents};
  const stopListening=useRef(null);
  // A gesture still in progress when the bar goes away must not leak listeners.
  useEffect(()=>()=>stopListening.current?.(),[]);

  function onPointerDown(event){
    // Keep a mouse drag from selecting text on the screen behind the bar.
    event.preventDefault();
    stopListening.current?.();
    const start={x:event.clientX,y:event.clientY,pointerId:event.pointerId};
    let last={x:start.x,y:start.y,at:event.timeStamp};
    const move=moveEvent=>{
      if(moveEvent.pointerId!==start.pointerId)return;
      // Remember when the finger last really moved, so a pause at the top reads as a hold.
      if(Math.hypot(moveEvent.clientX-last.x,moveEvent.clientY-last.y)>=STILL_PX)last={x:moveEvent.clientX,y:moveEvent.clientY,at:moveEvent.timeStamp};
    };
    const end=upEvent=>{
      if(upEvent.pointerId!==start.pointerId)return;
      stop();
      const risen=start.y-upEvent.clientY;
      const held=upEvent.timeStamp-last.at>=HOLD_FOR_RECENTS_MS;
      if(risen>=SWIPE_UP_PX&&held)handlers.current.onRecents();
      else handlers.current.onHome();
    };
    const cancel=cancelEvent=>{if(cancelEvent.pointerId===start.pointerId)stop();};
    function stop(){
      window.removeEventListener('pointermove',move);
      window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',cancel);
      stopListening.current=null;
    }
    window.addEventListener('pointermove',move);
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',cancel);
    stopListening.current=stop;
  }

  // aria-hidden: assistive technology uses the three buttons beside it instead.
  return <div className={styles.gestureHandle} onPointerDown={onPointerDown} aria-hidden="true"><span className={styles.gesturePill}/></div>;
}
