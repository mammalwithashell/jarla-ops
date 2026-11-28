const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const dt = parseLocalDate(dateStr);
  return `${MONTHS_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatFullDate(dateStr: string): string {
  if (!dateStr) return '';
  const dt = parseLocalDate(dateStr);
  return `${DAYS_SHORT[dt.getDay()]}, ${MONTHS_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

export function getDateParts(dateStr: string): {
  month: string;
  day: number;
  dow: string;
} {
  const dt = parseLocalDate(dateStr);
  return {
    month: MONTHS_SHORT[dt.getMonth()],
    day: dt.getDate(),
    dow: DAYS_SHORT[dt.getDay()],
  };
}

export function formatEventTime(isoStr: string, allDay?: number): string {
  if (allDay || !isoStr.includes('T')) return 'All day';
  const match = isoStr.match(/T(\d{2}):(\d{2})/);
  if (!match) return '';
  let h = Number(match[1]);
  const m = match[2];
  const ampm = h >= 12 ? 'p' : 'a';
  h = h % 12 || 12;
  return m === '00' ? `${h}${ampm}` : `${h}:${m}${ampm}`;
}

export function addDaysStr(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysInRange(start: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(addDaysStr(start, i));
  }
  return out;
}
