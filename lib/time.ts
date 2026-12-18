const CLOCK_FORMAT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Format an ISO timestamp as a 24-hour local clock time, e.g. "14:35". */
export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return CLOCK_FORMAT.format(date);
}

/** Convert an <input type="time"> value to an ISO timestamp on the given day. */
export function timeInputToIso(
  value: string,
  day: Date = new Date(),
): string | undefined {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  const local = new Date(day);
  local.setHours(hours, minutes, 0, 0);
  return local.toISOString();
}

/** Current local time formatted for an <input type="time"> value. */
export function nowTimeInputValue(now: Date = new Date()): string {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
