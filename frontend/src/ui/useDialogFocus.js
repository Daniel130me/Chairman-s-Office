import {useEffect,useRef} from 'react';

// Keyboard and screen-reader behaviour for anything drawn as a modal dialog over the
// phone (sheets, the notification shade, all apps, recent apps):
//   - focus moves into the dialog when it opens (unless a field inside already took it
//     with autoFocus), and returns to whatever was focused before when it closes;
//   - Tab and Shift+Tab stay inside the dialog;
//   - Escape closes it.
// Listeners sit on the dialog itself, so when dialogs stack only the focused one reacts.

const FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function useDialogFocus(onClose){
  const ref=useRef(null);
  // Latest onClose without re-running the effect (and re-stealing focus) every render.
  const closeRef=useRef(onClose);
  closeRef.current=onClose;

  useEffect(()=>{
    const node=ref.current;
    if(!node)return undefined;
    const previous=document.activeElement;
    if(!node.contains(document.activeElement)){
      const first=node.querySelector(FOCUSABLE);
      (first||node).focus({preventScroll:true});
    }
    function onKeyDown(event){
      if(event.key==='Escape'){
        event.stopPropagation();
        closeRef.current?.();
        return;
      }
      if(event.key!=='Tab')return;
      const items=[...node.querySelectorAll(FOCUSABLE)];
      if(!items.length){event.preventDefault();return;}
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
    node.addEventListener('keydown',onKeyDown);
    return()=>{
      node.removeEventListener('keydown',onKeyDown);
      // Only hand focus back if it is still somewhere this dialog owned (or nowhere),
      // so closing never yanks focus away from where the player has since moved.
      const active=document.activeElement;
      if(previous?.isConnected&&(!active||active===document.body||node.contains(active)))previous.focus({preventScroll:true});
    };
  },[]);

  return ref;
}
