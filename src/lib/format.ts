import { APP_TIMEZONE } from "./constants";

/** Décalage UTC de l'Afrique/Porto-Novo : UTC+1 toute l'année (pas d'heure d'été). */
const OFFSET_MS = 60 * 60 * 1000;

export function formatDateTime(iso: string | null | undefined, options: { withTime?: boolean } = {}): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const withTime = options.withTime ?? true;
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
  if (abs < 60) return rtf.format(diffSeconds, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSeconds / 86400), "day");
  return formatDateTime(iso, { withTime: false });
}

/** Bornes UTC de la journée locale (Afrique/Porto-Novo, UTC+1). */
export function getLocalDayBoundsUtc(reference: Date = new Date()): { start: Date; end: Date; localDate: string } {
  const shifted = new Date(reference.getTime() + OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const startMs = Date.UTC(year, month, day, 0, 0, 0) - OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  const localDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { start: new Date(startMs), end: new Date(endMs), localDate };
}

export function isValidTimeHHMM(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Retourne les prochains créneaux planifiés à partir des heures préférées (UTC+1). */
export function getUpcomingSlots(preferredTimes: string[], count = 6, now: Date = new Date()): Array<{
  iso: string;
  time: string;
  dayLabel: string;
  dateLabel: string;
}> {
  const times = [...new Set(preferredTimes.filter(isValidTimeHHMM))].sort();
  if (times.length === 0) return [];
  const shifted = new Date(now.getTime() + OFFSET_MS);
  const baseYear = shifted.getUTCFullYear();
  const baseMonth = shifted.getUTCMonth();
  const baseDay = shifted.getUTCDate();
  const slots: Array<{ iso: string; time: string; dayLabel: string; dateLabel: string }> = [];

  for (let offset = 0; offset < 14 && slots.length < count; offset += 1) {
    const localNoon = new Date(Date.UTC(baseYear, baseMonth, baseDay + offset, 12, 0, 0));
    const dayLabel =
      offset === 0
        ? "Aujourd'hui"
        : offset === 1
          ? "Demain"
          : new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long" }).format(localNoon);
    const dateLabel = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
    }).format(localNoon);
    for (const time of times) {
      const [hours, minutes] = time.split(":").map(Number);
      const slotMs = Date.UTC(baseYear, baseMonth, baseDay + offset, hours, minutes, 0) - OFFSET_MS;
      if (slotMs <= now.getTime()) continue;
      slots.push({
        iso: new Date(slotMs).toISOString(),
        time,
        dayLabel: dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1),
        dateLabel,
      });
      if (slots.length >= count) break;
    }
  }
  return slots;
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
