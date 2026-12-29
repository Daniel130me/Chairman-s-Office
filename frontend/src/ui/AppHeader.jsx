import {useEffect,useRef,useState} from 'react';
import {ChevronLeft} from 'lucide-react';

/** The scrolling container every app renders into (see App.jsx). */
const APP_SCROLL_ROOT='.app-surface';

/**
 * One UI style app bar: a large title in an open area at the top of the screen,
 * and a compact toolbar (back, title, actions) that stays pinned while the screen
 * scrolls. The toolbar's small title fades in once the large title has scrolled
 * under it, the way a Samsung app's header collapses.
 *
 * Render it as a direct child of the app's scrolling page (no wrapping element),
 * so the toolbar can stay pinned for the whole page.
 *
 * @param {string} title     Screen title.
 * @param {Function} back    Called by the back button.
 * @param {ReactNode} action Optional toolbar buttons (use the .icon-circle class and an aria-label).
 * @param {string} subtitle  Optional line under the large title.
 * @param {boolean} compact  Detail screens: show only the compact bar with its title.
 */
export function AppHeader({title,back,action,subtitle,compact=false}){
  const titleRef=useRef(null);
  const toolbarRef=useRef(null);
  const [collapsed,setCollapsed]=useState(false);

  useEffect(()=>{
    const heading=titleRef.current,toolbar=toolbarRef.current;
    // Older browsers without IntersectionObserver keep the large title only.
    if(compact||!heading||!toolbar||typeof IntersectionObserver==='undefined')return undefined;
    const root=heading.closest(APP_SCROLL_ROOT);
    // The title counts as hidden once it passes under the pinned toolbar.
    const observer=new IntersectionObserver(
      ([entry])=>setCollapsed(!entry.isIntersecting),
      {root,rootMargin:`-${toolbar.offsetHeight}px 0px 0px 0px`,threshold:0}
    );
    observer.observe(heading);
    return ()=>observer.disconnect();
  },[compact]);

  return <>
    <div ref={toolbarRef} className={'app-toolbar'+(compact?' compact':collapsed?' collapsed':'')}>
      <button type="button" className="icon-circle" onClick={back} aria-label="Back"><ChevronLeft size={24}/></button>
      {compact
        ?<h1 className="app-toolbar-title">{title}</h1>
        :<span className="app-toolbar-title" aria-hidden="true">{title}</span>}
      <div className="app-toolbar-actions">{action}</div>
    </div>
    {!compact&&<div className="app-header">
      <h1 ref={titleRef}>{title}</h1>
      {subtitle&&<p>{subtitle}</p>}
    </div>}
  </>;
}
