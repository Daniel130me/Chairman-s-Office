import {ClipboardList} from 'lucide-react';
export function Empty({title,description,icon:Icon=ClipboardList}){return <div className="empty"><Icon size={43} strokeWidth={1.35}/><h3>{title}</h3>{description&&<p>{description}</p>}</div>}
