// Detects when the open app is older than the live deployment. An installed PWA can
// stay open for hours and keep running the code it loaded; calls then fail against
// newer server behaviour. Pure helpers plus one small fetch, shared by the PWA.

export const BUILT_VERSION=process.env.NEXT_PUBLIC_APP_VERSION||'development';

/** True only when both versions are known and differ (development builds never reload). */
export function isStale(builtVersion,liveVersion){
  return Boolean(builtVersion&&liveVersion)&&builtVersion!=='development'&&liveVersion!=='development'&&builtVersion!==liveVersion;
}

/** Asks the server which version is live; never throws (offline means "not stale"). */
export async function liveVersion(fetchImpl=fetch){
  try{
    const res=await fetchImpl('/api/health',{cache:'no-store'});
    if(!res.ok)return null;
    const body=await res.json();
    return typeof body?.version==='string'?body.version:null;
  }catch{return null;}
}
