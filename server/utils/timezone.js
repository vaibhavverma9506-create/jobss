import { env } from '../config/env.js';

const DEFAULT_TZ = env.timezone || 'Asia/Kolkata';

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (or configured timezone).
 */
export function getDateKey(date = new Date(), timeZone = DEFAULT_TZ) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Returns UTC Date representing the start of today in Asia/Kolkata.
 */
export function getStartOfDayInTimezone(date = new Date(), timeZone = DEFAULT_TZ) {
  const dateKey = getDateKey(date, timeZone);
  // Asia/Kolkata is fixed UTC+05:30; for general tz support use offset detection
  if (timeZone === 'Asia/Kolkata') {
    return new Date(`${dateKey}T00:00:00.000+05:30`);
  }
  return new Date(`${dateKey}T00:00:00.000Z`);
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
