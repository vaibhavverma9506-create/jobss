import test from 'node:test';
import assert from 'node:assert/strict';
import { getRecentDays, getStartOfDayInTimezone } from '../utils/timezone.js';

test('local day boundaries account for fractional offsets and midnight transitions', () => {
  for (const [zone, instant, expected] of [
    ['Asia/Kolkata', '2026-01-01T18:30Z', '2026-01-01T18:30Z'],
    ['Asia/Kathmandu', '2026-01-01T01:00Z', '2025-12-31T18:15Z'],
    ['America/New_York', '2026-03-08T15:00Z', '2026-03-08T05:00Z'],
    ['America/Sao_Paulo', '2018-11-04T12:00Z', '2018-11-04T03:00Z']
  ]) {
    assert.deepEqual(getStartOfDayInTimezone(new Date(instant), zone), new Date(expected), zone);
  }
});

test('a seven-day chart includes each local date once across the autumn clock change', () => {
  const days = getRecentDays(new Date('2026-11-02T04:30Z'), 'America/New_York', 7);
  assert.deepEqual(days.map(day => day.key), [
    '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29',
    '2026-10-30', '2026-10-31', '2026-11-01'
  ]);
});
