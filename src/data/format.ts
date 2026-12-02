/** Presentation helpers. Stored values are never rewritten; only their display changes. */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Shows stored meeting dates consistently ("Dec 2, 2026"). Unrecognized text is returned as-is. */
export function formatMeetingDate(value: string): string {
  const match = ISO_DATE.exec(value.trim());
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function longToday(now = new Date()): string {
  return now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export function greeting(now = new Date()): string {
  const hour = now.getHours();
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
