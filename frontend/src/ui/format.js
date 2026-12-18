
export const dayLabel=d=>new Date(d).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
export const initials=s=>(s||'??').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
