import {useRef} from 'react';

// Minimal vertical swipe detection on pointer events (touch, pen and mouse alike).
// Returns props to spread on the element that receives the gesture.
const SWIPE_DISTANCE_PX=60;

export function useVerticalSwipe({onSwipeUp,onSwipeDown}){
  const start=useRef(null);
  return {
    onPointerDown:event=>{start.current={x:event.clientX,y:event.clientY};},
    onPointerUp:event=>{
      if(!start.current)return;
      const dy=event.clientY-start.current.y,dx=Math.abs(event.clientX-start.current.x);
      start.current=null;
      // Ignore mostly horizontal drags so scrolling sideways never unlocks or opens anything.
      if(Math.abs(dy)<SWIPE_DISTANCE_PX||dx>Math.abs(dy))return;
      if(dy<0)onSwipeUp?.();else onSwipeDown?.();
    },
    onPointerCancel:()=>{start.current=null;}
  };
}
