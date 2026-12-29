import {useLayoutEffect,useState} from 'react';

// How many items of a grid fit in whole rows inside the grid's own height.
//
// The home screen gives its app grid whatever height is left after the clock,
// widgets and any notice card. Rows that don't fully fit are left out instead of
// being cut through the middle (an icon with its name clipped off), the way a phone
// moves icons that don't fit to the next page; they stay one swipe away in All apps.
//
// The grid needs a height that doesn't depend on its content (here flex:1 with
// min-height:0), or removing rows would shrink it and the count would oscillate.
// Column count and row gap are read from the grid's computed style, so the CSS
// stays the single place they are set.
export function useFittingRows(gridRef,total){
  const [count,setCount]=useState(total);
  useLayoutEffect(()=>{
    const grid=gridRef.current;
    if(!grid||typeof ResizeObserver==='undefined')return undefined;
    const measure=()=>{
      const item=grid.firstElementChild;
      if(!item)return;
      const style=getComputedStyle(grid);
      const columns=Math.max(1,style.gridTemplateColumns.split(' ').filter(Boolean).length);
      const gap=parseFloat(style.rowGap)||0;
      const rowHeight=item.getBoundingClientRect().height;
      if(rowHeight<=0)return;
      const height=grid.clientHeight-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0);
      const rows=Math.max(1,Math.floor((height+gap)/(rowHeight+gap)));
      setCount(Math.min(total,rows*columns));
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(grid);
    return()=>observer.disconnect();
  },[gridRef,total]);
  return count;
}
