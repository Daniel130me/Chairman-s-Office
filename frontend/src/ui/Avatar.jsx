import {initials} from './format.js';
export function Avatar({name,size=46,style={},photo=false}){const hues=[206,22,164,270,39,130];const hue=hues[[...(name||'A')].reduce((a,c)=>a+c.charCodeAt(0),0)%hues.length];return <span className="avatar" style={{width:size,height:size,fontSize:size*.31,background:`linear-gradient(145deg,hsl(${hue},58%,75%),hsl(${hue+18},36%,35%))`,...style}}>{initials(name)}</span>}

/** Each member circle in a group picture, as a share of the whole picture. */
const GROUP_AVATAR_SCALE=.64;

/**
 * A group's picture, as a phone shows one: the first two members' avatars overlapping.
 * With fewer than two names it falls back to a single avatar.
 */
export function GroupAvatar({names=[],size=46}){
  if(names.length<2)return <Avatar name={names[0]||'Group'} size={size}/>;
  // The two circles overlap, so each carries one letter (the first name's) to stay readable.
  const small=Math.round(size*GROUP_AVATAR_SCALE);
  const firstName=n=>String(n||'').trim().split(/\s+/)[0];
  return <span className="group-avatar" style={{width:size,height:size}} aria-hidden="true">
    <Avatar name={firstName(names[0])} size={small} style={{fontSize:small*.42}}/>
    <Avatar name={firstName(names[1])} size={small} style={{fontSize:small*.42}}/>
  </span>;
}
