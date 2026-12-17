// Lesson Flow • shared web / JavaScriptCore timetable logic.
// All dates are Moscow school dates. Russia has used UTC+03:00 in Moscow
// throughout the supported academic years. Never parse device-local times.
const LF_DAY = 86400000;
export function today(now = Date.now()) {
  return new Date(+now + 3 * 3600000).toISOString().slice(0, 10);
}
export function timestamp(date, time = "00:00") {
  return Date.parse(date + "T" + time + ":00+03:00");
}
export function plusDays(date, n) {
  return today(timestamp(date) + n * LF_DAY);
}
function schoolWeekday(date) {
  return new Date(date + "T12:00:00Z").getUTCDay();
}
function occursOn(e, date) {
  return e.date === date || !!(e.weekly && e.date < date && schoolWeekday(e.date) === schoolWeekday(date));
}
export function overlaps(a, b) {
  if (a.cancelled || b.cancelled || a.deleted || b.deleted) return false;
  if (a.date && b.date && !occursOn(a, b.date) && !occursOn(b, a.date)) return false;
  return a.start < b.end && b.start < a.end;
}
function schoolRows(state, date) {
  const {cache, settings} = state;
  if (!cache || !cache.days || (settings && settings.source != null && settings.source !== cache.source)) return null;
  const rows = cache.days[date];
  return Array.isArray(rows) ? rows : null;
}
function priority(e) {
  return e.profile ? 3 : e.manual ? 2 : e.type === "consultation" ? 1 : 0;
}
function byTime(a, b) {
  return a.start < b.start ? -1 : a.start > b.start ? 1 :
    Number(!!a.cancelled) - Number(!!b.cancelled) || priority(b) - priority(a) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
export function dayEvents(state, date) {
  const rows = (schoolRows(state, date) || []).filter(e => e.date === date && !e.deleted && !e.manual);
  const profiles = rows.filter(e => e.profile && !e.cancelled);
  const list = [];
  for (const e of rows) {
    const rule = (state.overrides || {})[e.id];
    if (e.type === "consultation" && (!rule || !rule.selected)) continue;
    if (!e.profile && e.type === "lesson" && profiles.some(p => overlaps(p, e))) continue;
    const personalCancelled = !!(!e.cancelled && rule && rule.cancelled);
    list.push({...e, personalCancelled, cancelled: !!e.cancelled || personalCancelled});
  }
  for (const e of state.events || []) {
    if (!e.deleted && occursOn(e, date)) list.push({...e, date, manual: true});
  }
  return list.sort(byTime);
}

export function formatTimer(seconds) {
  const n = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  const two = x => String(x).padStart(2, "0");
  if (n >= 3600) return Math.floor(n / 3600) + " ч " + two(Math.floor(n / 60) % 60) + " мин";
  return two(Math.floor(n / 60)) + ":" + two(n % 60);
}

export function statusAt(state, now = Date.now()) {
  now = +now;
  const date = today(now);
  const result = (kind, current = null, next = null, start = 0, end = 0) => ({
    kind, current, next, start, end,
    progress: end > start ? Math.max(0, Math.min(1, (now - start) / (end - start))) : 0,
    remaining: Math.max(0, Math.ceil((end - now) / 1000))
  });
  const agenda = dayEvents(state, date)
    .filter(e => !e.cancelled && e.end > e.start)
    .map(e => ({e, s: timestamp(date, e.start), t: timestamp(date, e.end)}))
    .filter(({s,t}) => Number.isFinite(s) && Number.isFinite(t));
  const active = agenda.filter(x => x.s <= now && now < x.t)
    .sort((a,b) => priority(b.e) - priority(a.e) || b.s - a.s)[0];
  const future = agenda.filter(x => x.s > now);
  const next = future.length ? future[0].e : null;
  if (active) return result("active", active.e, next, active.s, active.t);
  const morning = timestamp(date, "08:00");
  if (future.length && (now < morning || future.length === agenda.length)) {
    const after = future.length > 1 ? future[1].e : null;
    return now < morning ? result("early", next, after, future[0].s) :
      result("before", next, after, morning, future[0].s);
  }
  if (next) {
    const lastEnd = agenda.reduce((t, x) => x.t <= now ? Math.max(t, x.t) : t, 0);
    const target = future[0].s;
    return result(target - lastEnd < 40 * 60000 ? "break" : "gap", null, next, lastEnd, target);
  }
  const school = schoolRows(state, date);
  const weekend = [0,6].includes(schoolWeekday(date));
  // A finished personal event alone cannot establish that school is over.
  if (!school && !weekend) return result("unknown");
  if (agenda.length || (school || []).some(e => e.type !== "consultation")) return result("done");
  return result("weekend");
}

// Resolve exact slots first so a removed first period does not shift all
// subsequent entries of a double lesson. Keep prior identity for moves.
function reconcileSchoolDay(before, incoming) {
  if (!incoming.length) return []; // parser emits [] only for confirmed days off
  if (!before) return incoming.map(e => ({...e})).sort(byTime);
  const remain = new Set(before);
  const links = new Map();
  const match = predicate => {
    for (const e of incoming) if (!links.has(e)) {
      for (const p of remain) {
        if (p.type === e.type && !!p.profile === !!e.profile && predicate(e, p)) {
          links.set(e, p);
          remain.delete(p);
          break;
        }
      }
    }
  };
  match((a,b) => a.title === b.title && a.start === b.start && a.teacher === b.teacher);
  match((a,b) => a.title === b.title && a.start === b.start);
  match((a,b) => a.title === b.title && a.teacher === b.teacher);
  match((a,b) => a.id === b.id && (a.profile || a.title === b.title));
  match((a,b) => a.title === b.title);
  // A different consultation at the same time is never auto-selected.
  match((a,b) => a.start === b.start && a.type === "lesson" && !b.cancelled);
  const ids = new Set(before.map(e=>e.id));
  const result = incoming.map(e => {
    const p = links.get(e);
    if (!p) {
      let id = e.id;
      for (let k=2; ids.has(id); k++) id = e.id + "-" + k;
      ids.add(id);
      return {...e,id,changed:true,change:e.cancelled ? "Отмена" : e.change || "Изменено"};
    }
    const moved = e.start !== p.start || e.end !== p.end;
    const replaced = e.title !== p.title || e.teacher !== p.teacher;
    const diff = moved || replaced || p.room !== e.room || !!p.cancelled !== !!e.cancelled;
    const changed = !!(diff || p.changed || e.changed);
    if (!changed) return {...e,id:p.id};
    const change = e.cancelled ? "Отмена" : moved ? "Перенос" : replaced ? "Замена" :
      diff ? "Изменено" : (!e.change || e.change === "Изменено") ? p.change || "Изменено" : e.change;
    return {...e,id:p.id,changed,change};
  });
  for (const e of remain) result.push({...e,cancelled:true,changed:true,change:"Отмена"});
  return result.sort(byTime);
}

export function updateCache(oldCache, parsedDays, source, now = Date.now()) {
  const fail = () => { throw new Error("Не удалось подтвердить расписание. Предыдущие данные сохранены."); };
  if (!source || !parsedDays || typeof parsedDays !== "object" || Array.isArray(parsedDays)) fail();
  const prior = oldCache && oldCache.source === source ? oldCache : null;
  if (prior && prior.syncedAt > +now) return prior;
  const keys = Object.keys(parsedDays);
  if (!keys.length || keys.length > 370) fail();
  const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const ids = new Set();
  for (const date of keys) {
    const list = parsedDays[date];
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(timestamp(date)) ||
        today(timestamp(date)) !== date || !Array.isArray(list) || list.length > 250) fail();
    for (const e of list) {
      if (!e || e.date !== date || !e.id || typeof e.id !== "string" || ids.has(e.id) ||
          !validTime.test(e.start) || !validTime.test(e.end) || e.start >= e.end ||
          typeof e.title !== "string" || !e.title.trim() || e.manual || e.deleted || e.weekly) fail();
      ids.add(e.id);
    }
  }
  if (!ids.size && parsedDays.schoolHolidays !== true) fail();
  const days = {};
  const cutoff = plusDays(today(now), -7);
  for (const date of Object.keys((prior && prior.days) || {})) {
    if (date >= cutoff) days[date] = prior.days[date];
  }
  for (const date of keys) {
    if (date >= cutoff) days[date] = reconcileSchoolDay(days[date], parsedDays[date]);
  }
  if (!keys.some(date => date >= cutoff)) fail();
  return {source, days, syncedAt: +now};
}
