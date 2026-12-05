const SHOP_TIMEZONE = 'Europe/Moscow';

function isValidTimeZone(value) {
  const zone = String(value || '').trim();
  if (!zone || zone.length > 64) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0);
    return true;
  } catch {
    return false;
  }
}

function normalizeTimeZone(value) {
  const zone = String(value || '').trim();
  return isValidTimeZone(zone) ? zone : SHOP_TIMEZONE;
}

function wallClock(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const out = {};
  for (const part of parts) {
    if (part.type !== 'literal') out[part.type] = part.value;
  }
  let year = Number(out.year);
  let month = Number(out.month);
  let day = Number(out.day);
  let hour = Number(out.hour);
  const minute = Number(out.minute);
  const second = Number(out.second);
  if (hour === 24) {
    hour = 0;
    const next = new Date(Date.UTC(year, month - 1, day) + 86400000);
    year = next.getUTCFullYear();
    month = next.getUTCMonth() + 1;
    day = next.getUTCDate();
  }
  return { year, month, day, hour, minute, second };
}

function offsetMs(date, timeZone) {
  const wall = wallClock(date, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - date.getTime();
}

function zonedMidnightUtc(year, month, day, timeZone) {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  let utc = guess - offsetMs(new Date(guess), timeZone);
  const again = guess - offsetMs(new Date(utc), timeZone);
  if (again !== utc) utc = again;
  return new Date(utc);
}

function monthBounds(now = new Date(), timeZone = SHOP_TIMEZONE) {
  const zone = normalizeTimeZone(timeZone);
  const wall = wallClock(now, zone);
  const start = zonedMidnightUtc(wall.year, wall.month, 1, zone);
  const nextMonth = wall.month === 12 ? 1 : wall.month + 1;
  const nextYear = wall.month === 12 ? wall.year + 1 : wall.year;
  const end = zonedMidnightUtc(nextYear, nextMonth, 1, zone);
  return { start: start.toISOString(), end: end.toISOString(), timeZone: zone };
}

function timeZonePlace(timeZone) {
  const zone = normalizeTimeZone(timeZone);
  if (zone === SHOP_TIMEZONE) return 'Москва';
  try {
    const name = new Intl.DisplayNames('ru', { type: 'timeZone' }).of(zone);
    if (name && name !== zone) return name;
  } catch {
    /* Keep the IANA name when the runtime has no Russian label. */
  }
  return zone;
}

function zoneCaption(timeZone, all) {
  const zone = normalizeTimeZone(timeZone);
  if (all || zone === SHOP_TIMEZONE) return 'Сутки по Москве';
  return `Сутки по времени тетради: ${timeZonePlace(zone)}`;
}

module.exports = {
  SHOP_TIMEZONE,
  isValidTimeZone,
  normalizeTimeZone,
  monthBounds,
  timeZonePlace,
  zoneCaption,
};
