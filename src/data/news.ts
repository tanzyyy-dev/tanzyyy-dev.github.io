export function visible(feature?: string, date?: string, now = Date.now()) {
  if (feature === 'recommended') return true;
  const start = Date.parse(date + 'T00:00:00+09:00');
  return now >= start && now < start + 14 * 86400000;
}
