import {useEffect,useRef,useState} from 'react';

// Connects the phone's own Back gesture/button (Android) to in-app navigation.
//
// A web app has no direct Back event, so this keeps one extra browser-history
// entry (a "guard") while there is somewhere to go back to inside the app. The
// system Back consumes the guard, fires popstate, and we navigate one step in
// the app instead of leaving it. This history-guard pattern is a widely used
// workaround rather than a web standard (flagged as non-standard).
export function useSystemBack({canGoBack,onBack,blocked=false}){
  const latest=useRef({canGoBack,onBack,blocked});
  latest.current={canGoBack,onBack,blocked};
  const guardActive=useRef(false),ignoreNextPop=useRef(false);
  const [pops,setPops]=useState(0);

  useEffect(()=>{
    function handlePop(){
      if(ignoreNextPop.current){ignoreNextPop.current=false;return;}
      guardActive.current=false;
      const {canGoBack:can,onBack:back,blocked:isBlocked}=latest.current;
      // While a call is on screen Back does nothing, so a stray swipe never ends it.
      if(!isBlocked&&can)back();
      setPops(n=>n+1);
    }
    window.addEventListener('popstate',handlePop);
    return()=>window.removeEventListener('popstate',handlePop);
  },[]);

  useEffect(()=>{
    const needGuard=canGoBack||blocked;
    if(needGuard&&!guardActive.current){
      window.history.pushState({chairmansOfficeGuard:true},'');
      guardActive.current=true;
    }else if(!needGuard&&guardActive.current){
      // Nothing left to go back to: drop the guard so the next Back leaves the app as expected.
      guardActive.current=false;
      ignoreNextPop.current=true;
      window.history.back();
    }
  },[canGoBack,blocked,pops]);
}
