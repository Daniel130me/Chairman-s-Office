// The present moment, as the characters of a world should know it.
//
// Every prompt that lets a character write must say what day and time it is in the
// world. Without it, relative words written earlier ("tomorrow at 10:00") get repeated
// as if they were still true, and a meeting that is today is called tomorrow.
import {calendarAhead,CALENDAR_DAYS} from './date-check.mjs';
import {dayNotes,IMPORTANT_DATES_RULE} from './important-dates.mjs';
import {sql} from '../backend/src/db.mjs';

export const PRESENT_MOMENT_RULE='Words like today, tomorrow or tonight in earlier messages and in memories were relative to when they were written (a memory\'s occurred_at); state every date from the present moment given here.'+' '+IMPORTANT_DATES_RULE;

/** "Tuesday 29 December, 10:00" in the given timezone, the way people say times. */
export function localWhen(value,timezone){
  try{return new Intl.DateTimeFormat('en-GB',{timeZone:timezone||'UTC',weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(new Date(value));}
  catch{return new Date(value).toISOString();}
}

/**
 * The present moment line for a world already loaded, with the coming days and their
 * weekdays: models get weekdays wrong when they work them out, so they look them up here
 * (lib/date-check.mjs).
 */
export function presentMoment(world,now=new Date()){
  const region=world?.region?' ('+world.region+' time)':'';
  return localWhen(now,world?.timezone)+region+'. Coming days: '+calendarAhead(now,world?.timezone||'UTC',CALENDAR_DAYS,day=>dayNotes(day,world||{}));
}

/** The present moment for a user's world, for prompts that have not loaded the world. */
export async function worldPresentMoment(userId,now=new Date()){
  const [world]=await sql('SELECT timezone,region,created_at FROM worlds WHERE user_id=$1 LIMIT 1',[userId]);
  return presentMoment(world,now);
}
