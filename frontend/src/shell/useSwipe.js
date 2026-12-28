import {useEffect,useRef} from 'react';

// Minimal vertical swipe detection on pointer events (touch, pen and mouse alike).
// Returns props to spread on the element that receives the gesture.
//
// The end of the gesture is heard on window, not the element, so a swipe that
// finishes past the edge of the screen still counts. Pointer capture would do the
// same, but it retargets the click to the container and would stop taps on the
// buttons inside (app icons, notifications) from working.
const SWIPE_DISTANCE_PX=60;

export function useVerticalSwipe({onSwipeUp,onSwipeDown}){
  const handlers=useRef({onSwipeUp,onSwipeDown});
  handlers.current={onSwipeUp,onSwipeDown};
  const stopListening=useRef(null);

  // A gesture still in progress when the screen goes away must not leak listeners.
  useEffect(()=>()=>stopListening.current?.(),[]);

  function onPointerDown(event){
    stopListening.current?.();
    const start={x:event.clientX,y:event.clientY,pointerId:event.pointerId};
    const end=upEvent=>{
      if(upEvent.pointerId!==start.pointerId)return;
      stop();
      const dy=upEvent.clientY-start.y,dx=Math.abs(upEvent.clientX-start.x);
      // Ignore short or mostly horizontal drags so scrolling sideways never unlocks or opens anything.
      if(Math.abs(dy)<SWIPE_DISTANCE_PX||dx>Math.abs(dy))return;
      if(dy<0)handlers.current.onSwipeUp?.();else handlers.current.onSwipeDown?.();
    };
    const cancel=cancelEvent=>{if(cancelEvent.pointerId===start.pointerId)stop();};
    function stop(){
      window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',cancel);
      stopListening.current=null;
    }
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',cancel);
    stopListening.current=stop;
  }

  return {onPointerDown};
}
