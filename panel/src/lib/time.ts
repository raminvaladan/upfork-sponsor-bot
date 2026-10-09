/** Every time the panel shows is in the workspace's time zone, not the browser's. */

export function partsIn(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday: get("weekday"),
    day: get("day"),
    month: get("month"),
  };
}

export function greeting(timeZone: string, date = new Date()) {
  const { hour } = partsIn(timeZone, date);
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function clock(timeZone: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(date);
}

export function longDate(timeZone: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(date);
}

/** "UTC+03:30" for a zone right now. */
export function offsetLabel(timeZone: string, date = new Date()) {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value;
    if (!name || name === "GMT") return "UTC+00:00";
    return name.replace("GMT", "UTC");
  } catch {
    return "";
  }
}

export function offsetMinutes(timeZone: string, date = new Date()) {
  const label = offsetLabel(timeZone, date);
  const match = /UTC([+-])(\d{2}):(\d{2})/.exec(label);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

export interface ZoneOption {
  value: string;
  label: string;
  hint: string;
  offset: number;
}

/** Every IANA zone the browser knows, sorted by offset then name, with "UTC" first. */
export function zoneOptions(): ZoneOption[] {
  const ids: string[] =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];
  const now = new Date();
  const zones = ids
    .filter((id) => id.includes("/") && !id.startsWith("Etc/"))
    .map((id) => ({
      value: id,
      label: id.replaceAll("_", " ").replace("/", " / "),
      hint: offsetLabel(id, now),
      offset: offsetMinutes(id, now),
    }))
    .sort((a, b) => a.offset - b.offset || a.label.localeCompare(b.label));
  return [{ value: "UTC", label: "UTC", hint: "UTC+00:00", offset: 0 }, ...zones];
}

export function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
