const DAY_MS = 86_400_000;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function localDateIso(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso() {
  return localDateIso(new Date());
}


function calendarDate(iso: string) {
  if (iso.length <= 10) return iso;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso.slice(0, 10) : localDateIso(parsed);
}

export function daysUntil(iso: string, from = todayIso()) {
  return Math.round((Date.parse(calendarDate(iso)) - Date.parse(from)) / DAY_MS);
}

export function formatDate(iso?: string) {
  if (!iso) return "—";
  const [d, m, y] = calendarDate(iso).split("-").reverse();
  return y ? `${d}-${m}-${y}` : `${d}-${m}`;
}

export function formatShortDate(iso: string) {
  return formatDate(iso);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDayMonth(iso: string) {
  const [, month, day] = calendarDate(iso).split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "pm" : "am"}`;
}

export function formatDateTime(iso: string) {
  const date = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return "—";
  const h = date.getHours();
  return `${formatDate(localDateIso(date))}, ${h % 12 || 12}:${pad(date.getMinutes())} ${h >= 12 ? "pm" : "am"}`;
}

export function formatRelative(iso: string, now = nowIso()) {
  const diff = Date.parse(iso) - Date.parse(now);
  const minutes = Math.round(Math.abs(diff) / 60_000);
  if (minutes < 1) return "just now";
  const days = Math.round(minutes / 1440);
  const months = Math.round(days / 30.44);
  const value =
    minutes < 60
      ? `${minutes} min`
      : minutes < 1440
        ? `${Math.round(minutes / 60)}h`
        : days < 60
          ? plural(days, "day")
          : months < 24
            ? plural(months, "month")
            : plural(Math.round(days / 365.25), "year");
  return diff >= 0 ? `in ${value}` : `${value} ago`;
}

export function formatFileSize(kb: number) {
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

export function formatInr(amount: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}

export const MASKED_AMOUNT = "₹ ••••••";

export function maskNumber(value: string) {
  const visibleFrom = value.replace(/[^a-z0-9]/gi, "").length - 4;
  let seen = 0;
  return value.replace(/[a-z0-9]/gi, (char) => (seen++ < visibleFrom ? "•" : char));
}

export function lastFour(value: string) {
  return value.replace(/\D/g, "").slice(-4);
}

export function endingOf(number: string, separator = " ·· ") {
  const ending = lastFour(number);
  return ending ? `${separator}${ending}` : "";
}

export function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

export type ExpiryTone = "expired" | "urgent" | "soon" | "upcoming" | "valid";

export type ExpiryStatus = { tone: ExpiryTone; days: number; label: string };

export const EXPIRY_WINDOW_DAYS = 60;
export const URGENT_DAYS = 3;
export const SOON_DAYS = 14;

export function expiryTone(days: number, windowDays = EXPIRY_WINDOW_DAYS): ExpiryTone {
  if (days < 0) return "expired";
  if (days <= URGENT_DAYS) return "urgent";
  if (days <= SOON_DAYS) return "soon";
  return days <= windowDays ? "upcoming" : "valid";
}

export function needsRenewal(tone: ExpiryTone | undefined) {
  return tone !== undefined && tone !== "valid";
}

export function relativeDay(days: number) {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days > 0 ? `In ${plural(days, "day")}` : `${plural(-days, "day")} overdue`;
}

function expiresLabel(days: number) {
  if (days === 0) return "Expires today";
  return days === 1 ? "Expires tomorrow" : `Expires in ${plural(days, "day")}`;
}

export function expiryStatusFor(days: number, date: string, windowDays = EXPIRY_WINDOW_DAYS): ExpiryStatus {
  const tone = expiryTone(days, windowDays);
  if (tone === "expired") return { tone, days, label: days === -1 ? "Expired yesterday" : `Expired ${plural(-days, "day")} ago` };
  return { tone, days, label: tone === "valid" ? `Valid till ${formatDate(date)}` : expiresLabel(days) };
}

export function getExpiryStatus(expiresOn?: string): ExpiryStatus | null {
  if (!expiresOn) return null;
  const days = daysUntil(expiresOn);
  return expiryStatusFor(days, expiresOn);
}

export const expiryTextClass: Record<ExpiryTone, string> = {
  expired: "text-destructive",
  urgent: "text-urgent",
  soon: "text-warning",
  upcoming: "text-info",
  valid: "text-success",
};

export const expiryToneClass: Record<ExpiryTone, string> = {
  expired: "bg-destructive/10 text-destructive",
  urgent: "bg-urgent/10 text-urgent",
  soon: "bg-warning/10 text-warning",
  upcoming: "bg-info/10 text-info",
  valid: "bg-success/10 text-success",
};
