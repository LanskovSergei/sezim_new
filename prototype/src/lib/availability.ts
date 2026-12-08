import type { Booking, DayPart, Psychologist, Slot, TimeOfDay } from "../types";

/** Часы начала сессий в каждой части дня. */
export const HOURS_BY_PART: Record<TimeOfDay, number[]> = {
  morning: [8, 9, 10, 11],
  afternoon: [12, 13, 14, 15, 16],
  evening: [17, 18, 19, 20, 21],
};

export const PART_LABELS: Record<TimeOfDay, string> = {
  morning: "Утро",
  afternoon: "День",
  evening: "Вечер",
};

/** Часы сетки расписания психолога: с 8:00 до 21:00. */
export const SCHEDULE_HOURS = Array.from({ length: 14 }, (_, i) => 8 + i);

/** Индекс дня недели, начиная с понедельника. */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** Расписание по умолчанию — из полей карточки психолога. */
export function defaultSchedule(psy: Psychologist): boolean[][] {
  const hours = psy.slots.flatMap((s) => HOURS_BY_PART[s]);
  return Array.from({ length: 7 }, (_, d) => {
    const on = psy.days.includes(d >= 5 ? "weekends" : "weekdays");
    return SCHEDULE_HOURS.map((h) => on && hours.includes(h));
  });
}

/** Сколько дней вперёд открыта запись. */
export const DAYS_AHEAD = 21;

/** Записаться можно не позже чем за 2 часа до начала. */
const MIN_LEAD_MS = 2 * 60 * 60 * 1000;

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function dayPart(date: Date): DayPart {
  const day = date.getDay();
  return day === 0 || day === 6 ? "weekends" : "weekdays";
}

export function partOfHour(hour: number): TimeOfDay {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

/** Детерминированный «шум»: одинаковое расписание при каждом открытии прототипа. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function slotAt(day: Date, hour: number): Slot {
  const date = startOfDay(day);
  date.setHours(hour, 0, 0, 0);
  const label = date.toLocaleDateString("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "long",
  });
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return { startsAt: date.toISOString(), label: `${label}, ${time}` };
}

/** Окна, которые уже заняты оплаченными записями любого клиента. */
export function takenSlots(bookings: Booking[], psychologistId: string): Set<string> {
  return new Set(
    bookings
      .filter((b) => b.psychologistId === psychologistId && b.status === "paid")
      .map((b) => b.startsAt),
  );
}

/**
 * Свободные часы психолога в выбранный день.
 * Если психолог сохранил своё расписание, берём рабочие часы из него.
 */
export function freeHours(
  psy: Psychologist,
  day: Date,
  taken: Set<string>,
  schedule: boolean[][] | null = null,
  now = new Date(),
): number[] {
  const offset = Math.round(
    (startOfDay(day).getTime() - startOfDay(now).getTime()) / 86_400_000,
  );
  if (offset < psy.nearestDays || offset >= psy.nearestDays + DAYS_AHEAD) return [];
  const working = schedule
    ? SCHEDULE_HOURS.filter((_, i) => schedule[weekdayIndex(day)][i])
    : psy.days.includes(dayPart(day))
      ? psy.slots.flatMap((part) => HOURS_BY_PART[part]).sort((a, b) => a - b)
      : [];

  const key = dateKey(day);
  return working.filter((hour) => {
      const slot = slotAt(day, hour);
      if (new Date(slot.startsAt).getTime() - now.getTime() < MIN_LEAD_MS) return false;
      if (taken.has(slot.startsAt)) return false;
      return hash(`${psy.id}:${key}:${hour}`) % 10 < 8;
    });
}

/** Дни, начиная с которых у психолога открыта запись. */
export function bookingDays(psy: Psychologist, now = new Date()): Date[] {
  const first = startOfDay(addDays(now, Math.max(psy.nearestDays, 0)));
  return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(first, i));
}

/** Горящее окно: начинается в ближайшие 48 часов и ещё не занято. */
export const HOT_WINDOW_HOURS = 48;
/** Скидка на горящее окно. */
export const HOT_DISCOUNT = 0.15;

/** Акция «Счастливые часы»: эти часы на календаре отмечены отдельно от горящих. */
export const PROMO_HOURS = [10, 16];
export const PROMO_DISCOUNT = 0.1;
export const PROMO_TITLE = "Счастливые часы";

export function isHot(startsAt: string, now = new Date()): boolean {
  const hours = (new Date(startsAt).getTime() - now.getTime()) / 3_600_000;
  return hours >= 0 && hours <= HOT_WINDOW_HOURS;
}

export function isPromo(startsAt: string): boolean {
  return PROMO_HOURS.includes(new Date(startsAt).getHours());
}

/** Почему у выбранного слота скидка. null — обычная цена. */
export function discountReason(startsAt: string, now = new Date()): string | null {
  const hot = isHot(startsAt, now);
  const promo = isPromo(startsAt);
  if (hot && promo) {
    return `Горящая сессия и «${PROMO_TITLE}»: действует большая скидка, −${HOT_DISCOUNT * 100}%.`;
  }
  if (hot) return `Горящая сессия: до начала меньше ${HOT_WINDOW_HOURS} часов, поэтому цена ниже.`;
  if (promo) return `«${PROMO_TITLE}»: акционное окно, размер скидки задаёт маркетинг.`;
  return null;
}

/** Цена сессии со скидкой горящего окна или акции; если обе — берётся большая. */
export function slotPrice(price: number, startsAt: string, now = new Date()): number {
  const hot = isHot(startsAt, now);
  const promo = isPromo(startsAt);
  if (!hot && !promo) return price;
  const factor = Math.min(hot ? 1 - HOT_DISCOUNT : 1, promo ? 1 - PROMO_DISCOUNT : 1);
  return Math.round((price * factor) / 10) * 10;
}
