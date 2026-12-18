import {BriefcaseBusiness} from 'lucide-react';
import {icons,apps} from '../apps/registry.js';
export function IconTile({id,color,size='normal',onClick,label}){const Icon=icons[id]||BriefcaseBusiness;const title=label||apps.find(a=>a[0]===id)?.[1]||id;return <button className={'app-tile '+(size==='small'?'small':'')} onClick={onClick} title={title}><span className="app-symbol" style={{background:color||apps.find(a=>a[0]===id)?.[2]||'#7486aa',color:id==='calendar'?'#273148':'white'}}><Icon size={size==='small'?23:28} strokeWidth={2.2}/></span><span>{title}</span></button>}
