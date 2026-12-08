import { useEffect, useMemo, useState } from "react";
import { Brand } from "../components/Brand";
import { DiscountInfo } from "../components/DiscountInfo";
import { isHot, isPromo } from "../lib/availability";
import { plural } from "../lib/labels";
import { loadAvailability, poolDays } from "../lib/pool";
import type { Psychologist, Slot } from "../types";

type Props = {
  /** Подходящие по анкете психологи: считаем окна только у них. */
  list: Psychologist[];
  /** Окно, выбранное раньше, — открываем на нём. */
  initial?: Slot | null;
  backLabel?: string;
  onBack?: () => void;
  onPick: (slot: Slot) => void;
};

const WEEKDAYS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

function monthKey(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth();
}

function psyCount(n: number): string {
  return `${n} ${plural(n, ["психолог", "психолога", "психологов"])}`;
}

/** Шаг «Когда удобно»: общий календарь всех подходящих психологов. */
export function TimeFirst({ list, initial = null, onPick }: Props) {
  const [days, setDays] = useState<ReturnType<typeof poolDays> | null>(null);
  const [dayIndex, setDayIndex] = useState(0);
  const [hour, setHour] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    loadAvailability(list).then((avail) => {
      if (!active) return;
      const next = poolDays(list, avail);
      setDays(next);
      const start = initial ? new Date(initial.startsAt) : null;
      const chosen = start
        ? next.findIndex((d) => d.date.toDateString() === start.toDateString())
        : -1;
      setDayIndex(chosen >= 0 ? chosen : Math.max(next.findIndex((d) => d.hours.length > 0), 0));
      setHour(chosen >= 0 && start ? start.getHours() : null);
    });
    return () => {
      active = false;
    };
  }, [list, initial]);

  const day = days?.[dayIndex];
  const picked = day?.hours.find((h) => h.hour === hour);
  const visibleMonth = day?.date ?? days?.[0]?.date;
  const dayHasHot = Boolean(day?.hours.some((h) => isHot(h.slot.startsAt)));
  const cells = useMemo(() => {
    if (!days || !visibleMonth) return [];
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const count = new Date(year, month + 1, 0).getDate();
    const lead = Array.from({ length: offset }, (_, i) => {
      const date = new Date(year, month, 1 - offset + i);
      return { date, index: -1, outside: true };
    });
    const current = Array.from({ length: count }, (_, i) => {
      const date = new Date(year, month, i + 1);
      const index = days.findIndex((d) => d.date.toDateString() === date.toDateString());
      return { date, index, outside: false };
    });
    return [...lead, ...current];
  }, [days, visibleMonth]);

  function goMonth(delta: number) {
    if (!days || !visibleMonth) return;
    const target = monthKey(visibleMonth) + delta;
    const next = days.findIndex((d) => monthKey(d.date) === target && d.hours.length > 0);
    if (next >= 0) {
      setDayIndex(next);
      setHour(null);
    }
  }

  return (
    <div className="screen calendar-screen" style={{ overflowY: "auto" }}>
      <Brand />
      <h2 className="cal-title">Запись к психологу</h2>
      <p className="fit-count">
        {picked
          ? `В это время свободны ${psyCount(picked.ids.length)}`
          : `Под ваш запрос подходят ${psyCount(list.length)}`}
      </p>

      {!days && <p className="hint">Собираем расписание психологов…</p>}

      {days && visibleMonth && (
        <>
          <div className="cal-head">
            <button
              className="cal-nav"
              aria-label="Предыдущий месяц"
              disabled={!days.some((d) => monthKey(d.date) < monthKey(visibleMonth) && d.hours.length > 0)}
              onClick={() => goMonth(-1)}
            >
              ‹
            </button>
            <strong>
              {`${visibleMonth.toLocaleDateString("ru-RU", { month: "long" })} ${visibleMonth.getFullYear()}`.replace(
                /^./,
                (letter) => letter.toUpperCase(),
              )}
            </strong>
            <button
              className="cal-nav"
              aria-label="Следующий месяц"
              disabled={!days.some((d) => monthKey(d.date) > monthKey(visibleMonth) && d.hours.length > 0)}
              onClick={() => goMonth(1)}
            >
              ›
            </button>
          </div>
          <div className="cal-week">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div className="cal-grid" role="listbox" aria-label="Дата">
            {cells.map((cell) => {
              const open = cell.index >= 0 && days[cell.index].hours.length > 0;
              return (
                <button
                  key={cell.date.toISOString()}
                  className={`cal-cell ${open ? "open" : ""} ${cell.index === dayIndex ? "on" : ""}`}
                  disabled={!open}
                  aria-selected={cell.index === dayIndex}
                  onClick={() => {
                    setDayIndex(cell.index);
                    setHour(null);
                  }}
                >
                  <span className="cal-num">{cell.date.getDate()}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {day && (
        <>
          <h3 className="hours-title">Пожалуйста, выберите время</h3>
          <p className="hint hours-tz">Время Астаны · UTC+5</p>
          {day.hours.length === 0 && <p>В этот день свободных окон нет.</p>}
          <div className="hours">
            {day.hours.map((h) => {
              const hotHour = isHot(h.slot.startsAt);
              const promoHour = isPromo(h.slot.startsAt);
              return (
                <button
                  key={h.hour}
                  className={`hour ${hour === h.hour ? "on" : ""} ${hotHour ? "hot" : ""} ${promoHour && !hotHour ? "promo" : ""}`}
                  aria-label={`${h.hour}:00${hotHour ? ", горящее окно" : ""}${promoHour ? ", акция" : ""}, свободно ${psyCount(h.ids.length)}`}
                  onClick={() => setHour(h.hour)}
                >
                  {String(h.hour).padStart(2, "0")}:00
                  {hotHour && (
                    <span className="bolt" aria-hidden="true">
                      ⚡
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="pay-sticky">
        <DiscountInfo startsAt={picked?.slot.startsAt ?? null} hasHotSlots={dayHasHot} />
        <button className="btn cal-cta" disabled={!picked} onClick={() => picked && onPick(picked.slot)}>
          Выбрать психолога
        </button>
      </div>
    </div>
  );
}
