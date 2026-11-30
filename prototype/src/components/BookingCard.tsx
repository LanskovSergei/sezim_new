import type { ReactNode } from "react";
import { psychologists } from "../data/psychologists";
import { Avatar } from "./Avatar";
import { PAYMENT_LABELS, formatMoney } from "../lib/labels";
import type { Booking } from "../types";

type Props = {
  booking: Booking;
  /** Сессия уже прошла: другой статус и без подсказки про ссылку на комнату. */
  past?: boolean;
  /** Кнопки действий под карточкой. */
  children?: ReactNode;
};

export function BookingCard({ booking, past = false, children }: Props) {
  const psy = psychologists.find((p) => p.id === booking.psychologistId);
  const cancelled = booking.status === "cancelled";
  return (
    <div className="card static">
      <div className="header" style={{ marginBottom: 8 }}>
        <span className="hint">{past ? "Прошедшая сессия" : "Ближайшая сессия"}</span>
        <span className={`badge end ${cancelled ? "" : past ? "" : "confirmed"}`}>
          {cancelled ? "Отменена" : past ? "Прошла" : "Подтверждена"}
        </span>
      </div>
      <div className="slot">{booking.slotLabel}</div>
      <div className="pay-person">
        <Avatar name={booking.psychologistName} src={psy?.photo} />
        <div className="grow">
          <strong>{booking.psychologistName}</strong>
          {psy && <div className="hint">{psy.method}</div>}
          <div className="hint">Онлайн-сессия</div>
        </div>
      </div>
      <div className="header" style={{ marginBottom: 0 }}>
        <span className="hint">
          {cancelled ? "Отменена" : "Оплачено"} · {PAYMENT_LABELS[booking.method]}
        </span>
        <strong>{formatMoney(booking.amount)}</strong>
      </div>
      {cancelled && (
        <div className="hint" style={{ marginTop: 8 }}>
          {booking.refund
            ? `Возврат ${formatMoney(booking.refund)} на карту`
            : "Отменена позже чем за 24 часа, без возврата"}
        </div>
      )}
      {!past && !cancelled && (
        <div className="hint" style={{ marginTop: 8 }}>
          Ссылка на комнату придёт за 15 минут до начала.
        </div>
      )}
      {booking.rating && (
        <div className="hint" style={{ marginTop: 8 }}>
          Ваша оценка: {"★".repeat(booking.rating)}
          {"☆".repeat(5 - booking.rating)}
        </div>
      )}
      {children && <div className="card-actions">{children}</div>}
    </div>
  );
}
