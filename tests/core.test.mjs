import test from "node:test";
import assert from "node:assert/strict";
import {today, plusDays, timestamp, dayEvents, overlaps, updateCache, statusAt, formatTimer} from "../src/core.js";

const d = "2026-12-17", source = "sheet";
const at = t => timestamp(d, t);
const event = (id,start,end,props={}) => ({
  id,date:d,title:id,start,end,type:"lesson",teacher:"",room:"",source,profile:false,
  changed:false,cancelled:false,manual:false,weekly:false,...props
});
const a=event("A","09:00","09:45"), b=event("B","10:24","11:09"), c=event("C","11:49","12:34");
const cache = (...rows) => ({days:{[d]:rows},syncedAt:at("07:00"),source});
const state = (...rows) => ({cache:cache(...rows),settings:{source},events:[],overrides:{}});
const check = (time,s=state(a,b,c)) => statusAt(s,at(time));
const sync = (old,...rows) => updateCache(old,{[d]:rows},source,at("08:00")).days[d];

test("Moscow midnight, New Year, month and leap day",()=>{
  assert.equal(today(Date.parse("2026-12-31T20:59:59Z")),"2026-12-31");
  assert.equal(today(Date.parse("2026-12-31T21:00:00Z")),"2027-01-01");
  assert.equal(plusDays("2026-12-31",1),"2027-01-01");
  assert.equal(plusDays("2028-03-01",-1),"2028-02-29");
  assert.equal(at("08:00"),Date.parse("2026-12-17T05:00:00Z"));
});
test("early and countdown after 08:00",()=>{
  assert.equal(check("07:59").kind,"early");
  assert.equal(check("07:59").current.id,"A");
  assert.equal(check("07:59").end,0);
  assert.equal(check("08:00").kind,"before");
  assert.equal(check("08:00").remaining,3600);
  assert.equal(check("08:45").progress,.75);
  assert.equal(check("08:45").next.id,"B");
});
test("absolute timer boundaries including subsecond edge",()=>{
  assert.equal(check("09:00").progress,0);
  assert.equal(check("09:00").kind,"active");
  assert.equal(check("09:00").remaining,2700);
  assert.equal(check("09:15").progress,1/3);
  assert.equal(statusAt(state(a),at("09:45")-1).remaining,1);
  assert.equal(statusAt(state(a),at("09:45")).kind,"done");
  assert.equal(check("09:45").kind,"break");
  assert.equal(check("09:45").next.id,"B");
  assert.equal(check("10:24").current.id,"B");
  assert.equal(check("11:09").kind,"gap");
  assert.equal(check("11:29").progress,.5);
  assert.equal(check("12:34").remaining,0);
  assert.equal(check("12:34").kind,"done");
});
test("timer human-readable precision",()=>{
  assert.equal(formatTimer(-2),"00:00");
  assert.equal(formatTimer(.01),"00:01");
  assert.equal(formatTimer(3599),"59:59");
  assert.equal(formatTimer(7500),"2 ч 05 мин");
});
test("weekend, official vacation, unavailable, stale week",()=>{
  assert.equal(statusAt({},timestamp("2026-12-19","08:00")).kind,"weekend");
  assert.equal(check("09:15",{}).kind,"unknown");
  assert.equal(check("09:15",state()).kind,"weekend");
  assert.equal(statusAt(state(a),timestamp(plusDays(d,7),"09:15")).kind,"unknown");
  assert.equal(check("09:15",{...state(a),settings:{source:"other"}}).kind,"unknown");
});
test("meals have independent timers",()=>{
  for (const type of ["breakfast","lunch"]) {
    const row=event(type,"09:45","10:15",{type});
    const v=check("10:00",state(a,row,b));
    assert.equal(v.kind,"active");
    assert.equal(v.current.type,type);
    assert.equal(v.progress,.5);
    assert.equal(v.remaining,900);
    assert.equal(v.next.id,"B");
  }
});
test("consultation opt-in, personal cancellation and school cancellation",()=>{
  const s=state(a,{...b,type:"consultation"},{...c,cancelled:true});
  assert.equal(dayEvents(s,d).length,2);
  s.overrides.B={selected:true};
  s.overrides.A={cancelled:true};
  s.overrides.C={cancelled:false};
  const items=dayEvents(s,d);
  assert.equal(items.length,3);
  assert.equal(items[0].personalCancelled,true);
  assert.equal(items[2].cancelled,true);
  assert.equal(check("09:15",s).current.id,"B");
  assert.equal(check("11:10",s).kind,"done");
  s.overrides.A.cancelled=false;
  assert.equal(check("09:15",s).current.id,"A");
});
test("weekly, one-time, deleted and before-eight manual entries",()=>{
  const s=state(a,b);
  s.events=[event("W","07:00","08:10",{weekly:true,manual:true,type:"manual"}),
    event("Z","07:00","08:00",{deleted:true,manual:true}),
    event("O","20:00","21:00",{manual:true})];
  assert.equal(check("07:20",s).kind,"active");
  assert.equal(check("07:20",s).current.id,"W");
  assert.equal(dayEvents(s,d).length,4);
  assert.equal(dayEvents(s,plusDays(d,7)).length,1);
  assert.equal(dayEvents(s,plusDays(d,7))[0].date,plusDays(d,7));
  assert.equal(dayEvents(s,plusDays(d,-7)).length,0);
  assert.equal(dayEvents(s,plusDays(d,6)).length,0);
  assert.equal(s.events[0].date,d);
});
test("collisions use half-open ranges and weekly recurrence",()=>{
  assert.equal(overlaps(a,{...a,start:a.end,end:"10:00"}),false);
  assert.equal(overlaps(a,{...a,start:"09:44"}),true);
  assert.equal(overlaps(a,{...a,cancelled:true}),false);
  assert.equal(overlaps(a,{...a,date:plusDays(d,7)}),false);
  assert.equal(overlaps({...a,weekly:true},{...a,date:plusDays(d,7)}),true);
  assert.equal(overlaps({...a,weekly:true},{...a,date:plusDays(d,-7)}),false);
});
test("profile wins without erasing overlapping manual events",()=>{
  const s=state(a,{...a,id:"P",profile:true});
  s.events=[event("M","09:10","09:20",{type:"manual",manual:true})];
  assert.equal(dayEvents(s,d).length,2);
  assert.equal(check("09:15",s).current.id,"P");
  assert.equal(s.events.length,1);
});
test("missing dates retained, sources isolated, stale sync ignored",()=>{
  const old=cache(a);
  const x=plusDays(d,1);
  const days={[x]:[{...b,date:x}]};
  const fresh=updateCache(old,days,source,at("09:00"));
  assert.equal(fresh.days[d][0].id,"A");
  assert.equal(fresh.days[x][0].changed,false);
  assert.equal(updateCache(old,days,"another",at("09:00")).days[d],undefined);
  assert.equal(updateCache(fresh,days,source,at("08:30")).syncedAt,at("09:00"));
});
test("deleted remains crossed out, reinstatement restores prior ID",()=>{
  const rows=sync(cache(a,b),a);
  assert.equal(rows[1].cancelled,true);
  assert.equal(rows[1].change,"Отмена");
  assert.equal(sync(cache(...rows),a).length,2);
  const restored=sync(cache(...rows),a,b);
  assert.equal(restored[1].id,b.id);
  assert.equal(restored[1].cancelled,false);
  assert.equal(restored[1].change,"Изменено");
});
test("substitution, movement, room change and red formatting",()=>{
  const moved=sync(cache(a),{...a,id:"new",start:"09:10"})[0];
  assert.equal(moved.id,"A");
  assert.equal(moved.change,"Перенос");
  assert.equal(sync(cache(a),{...a,teacher:"X"})[0].change,"Замена");
  assert.equal(sync(cache(a),{...a,room:"12A"})[0].change,"Изменено");
  const red=sync(null,{...a,changed:true})[0];
  assert.equal(red.cancelled,false);
  assert.equal(red.changed,true);
});
test("consultation selection and manual events survive refresh",()=>{
  const con={...b,type:"consultation"};
  const s=state(a,con);
  s.overrides.B={selected:true};
  s.events=[{...c,manual:true}];
  s.cache=updateCache(s.cache,{[d]:[a,{...con,id:"moved",start:"10:30"}]},source,at("08:00"));
  assert.equal(dayEvents(s,d).length,3);
  assert.equal(dayEvents(s,d)[1].id,"B");
  assert.equal(dayEvents(s,d)[2].manual,true);
});
test("malformed batches cannot replace valid cache",()=>{
  const old=cache(a);
  for(const days of [{},{[d]:[]},{[d]:[a,a]},{[d]:[{...a,end:"09:00"}]},{[d]:[null]},{"2026-02-30":[]},null]) {
    assert.throws(()=>updateCache(old,days,source,at("08:00")));
  }
  assert.equal(old.days[d][0].id,"A");
  const holidays=Object.defineProperty({[d]:[]},"schoolHolidays",{value:true});
  assert.equal(updateCache(old,holidays,source,at("08:00")).days[d].length,0);
});
