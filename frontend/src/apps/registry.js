import {Phone,MessageCircle,Users,CalendarDays,BriefcaseBusiness,Landmark,FileText,Scale,ShieldCheck,Settings as SettingsIcon,Check,Headphones,Building2,TrendingUp,Newspaper,Mail as MailIcon,ClipboardList,Globe2,HandCoins,Boxes,Plane,HeartHandshake} from 'lucide-react';

// Every app on the phone: its id (also the page name), full name, the short
// name shown under its home-screen icon, icon colour and glyph.
const APP_DEFINITIONS=[
  {id:'phone',name:'Phone',short:'Phone',color:'#16b662',icon:Phone},
  {id:'messages',name:'Messages',short:'Messages',color:'#2687ee',icon:MessageCircle},
  {id:'contacts',name:'Contacts',short:'Contacts',color:'#ed9070',icon:Users},
  {id:'calendar',name:'Calendar',short:'Calendar',color:'#f5f6f9',icon:CalendarDays,glyph:'#273148'},
  {id:'board',name:'Boardroom',short:'Board',color:'#615ac9',icon:BriefcaseBusiness},
  {id:'finance',name:'Finance',short:'Bank',color:'#129ba0',icon:Landmark},
  {id:'companies',name:'Portfolio',short:'Portfolio',color:'#3c79db',icon:Building2},
  {id:'employees',name:'Employees',short:'People',color:'#bb7656',icon:Users},
  {id:'activity',name:'Activity',short:'Activity',color:'#55788e',icon:ClipboardList},
  {id:'operations',name:'Operations',short:'Operations',color:'#287e82',icon:BriefcaseBusiness},
  {id:'investigations',name:'Investigations',short:'Inquiries',color:'#b77c45',icon:ShieldCheck},
  {id:'approvals',name:'Approvals',short:'Approvals',color:'#3577bb',icon:Check},
  {id:'family',name:'Family Office',short:'Family',color:'#4b8c74',icon:HandCoins},
  {id:'travel',name:'Travel & Lifestyle',short:'Concierge',color:'#467e9e',icon:Plane},
  {id:'security',name:'Security',short:'Security',color:'#b45a55',icon:ShieldCheck},
  {id:'giving',name:'Philanthropy',short:'Giving',color:'#4d8d79',icon:HeartHandshake},
  {id:'inventory',name:'Inventory',short:'Inventory',color:'#9b7545',icon:Boxes},
  {id:'loans',name:'Loans',short:'Loans',color:'#557b9e',icon:Landmark},
  {id:'acquisitions',name:'Investments',short:'Markets',color:'#3d8878',icon:TrendingUp},
  {id:'news',name:'News',short:'News',color:'#567fbd',icon:Newspaper},
  {id:'mail',name:'Mail',short:'Mail',color:'#357fbe',icon:MailIcon},
  {id:'documents',name:'Documents',short:'Files',color:'#e7b452',icon:FileText},
  {id:'deals',name:'Deals',short:'Deals',color:'#ad84d4',icon:Scale},
  {id:'intelligence',name:'Intelligence',short:'Intelligence',color:'#705ac6',icon:Globe2},
  {id:'assistant',name:'Chief of Staff',short:'Chief of Staff',color:'#d8aa68',icon:Headphones},
  {id:'settings',name:'Settings',short:'Settings',color:'#8490a1',icon:SettingsIcon}
];

const BY_ID=new Map(APP_DEFINITIONS.map(app=>[app.id,app]));
const FALLBACK={name:'App',short:'App',color:'#7486aa',icon:BriefcaseBusiness};

/** All apps in drawer order. */
export const APPS=Object.freeze(APP_DEFINITIONS);

/** The definition for an app id, or a neutral fallback for unknown ids. */
export function appDefinition(id){
  return BY_ID.get(id)||{...FALLBACK,id};
}

/** True when the id names an app (as opposed to a detail page such as a conversation). */
export function isAppId(id){
  return BY_ID.has(id);
}
