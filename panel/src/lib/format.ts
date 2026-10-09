/** "just now", "4 min ago", "3 h ago", "2 days ago", then a date. */
export function relativeTime(value: string | Date | null | undefined, now = Date.now()) {
  if (!value) return "never";
  const at = typeof value === "string" ? new Date(value).getTime() : value.getTime();
  const seconds = Math.round((now - at) / 1000);
  if (seconds < 0) return "just now";
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "yesterday" : `${days} days ago`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function count(value: number) {
  return value.toLocaleString("en-US");
}

/** A short date in the workspace's zone: "Oct 9, 2026". */
export function shortDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${count(n)} ${n === 1 ? one : many}`;
}
