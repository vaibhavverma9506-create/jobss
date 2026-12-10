import { env } from '../config/env.js';

const DEFAULT_TZ = env.timezone || 'Asia/Kolkata';

const formatters = new Map();

export function getDateKey(date = new Date(), timeZone = DEFAULT_TZ) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
    }));
  }
  const parts = formatters.get(timeZone).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return [map.year, map.month, map.day].join('-');
}

// Find the first instant of this local date, even when clocks skip midnight.
export function getStartOfDayInTimezone(date = new Date(), timeZone = DEFAULT_TZ) {
  const key = getDateKey(date, timeZone);
  let high = date.getTime();
  let low = high - 48 * 60 * 60 * 1000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (getDateKey(mid, timeZone) < key) low = mid + 1;
    else high = mid;
  }
  return new Date(low);
}

export function getRecentDays(date, timeZone, count) {
  const days = [];
  let cursor = date;
  while (days.length < count) {
    const start = getStartOfDayInTimezone(cursor, timeZone);
    days.push({ key: getDateKey(cursor, timeZone), start });
    cursor = new Date(start.getTime() - 1);
  }
  return days.reverse();
}

export function formatInTimezone(date, timeZone = DEFAULT_TZ) {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}
