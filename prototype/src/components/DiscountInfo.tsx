import {
  HOT_DISCOUNT,
  HOT_WINDOW_HOURS,
  PROMO_DISCOUNT,
  PROMO_TITLE,
  discountReason,
} from "../lib/availability";

type Props = {
  startsAt?: string | null;
  /** Есть ли в выбранном дне горящие окна — влияет на текст до выбора часа. */
  hasHotSlots?: boolean;
};

function formatSessionLine(startsAt: string): string {
  const date = new Date(startsAt);
  const dayMonth = date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return `${dayMonth} · ${time} · по времени Астаны`;
}

function ChatBubbleIcon() {
  return (
    <svg className="info-session-icon" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="20" height="16" rx="5" fill="#F2DF7F" />
      <path d="M7 17.5 9.2 15H17a4 4 0 0 0 4-4V7" stroke="#F2DF7F" strokeWidth="3" strokeLinecap="round" />
      <rect x="5.5" y="6.2" width="11" height="1.8" rx="0.9" fill="#2B3034" opacity="0.35" />
      <rect x="5.5" y="10" width="7.5" height="1.8" rx="0.9" fill="#2B3034" opacity="0.35" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg className="info-bolt-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M10.2 1.5 4.5 10.2h4.1L7.8 16.5 13.5 7.8h-4.1L10.2 1.5Z" fill="#F2DF7F" stroke="#E6C45A" strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}

/** Плашка под календарём: подсказка про скидки или подтверждение выбранной онлайн-сессии. */
export function DiscountInfo({ startsAt = null, hasHotSlots = true }: Props) {
  if (startsAt) {
    const reason = discountReason(startsAt);
    return (
      <aside className="info-window info-session" aria-label="Онлайн-сессия">
        <div className="info-title">
          <ChatBubbleIcon />
          <strong>Онлайн-сессия</strong>
        </div>
        <p className="info-session-line">{formatSessionLine(startsAt)}</p>
        {reason && <p className="info-reason">{reason}</p>}
      </aside>
    );
  }

  if (!hasHotSlots) {
    return (
      <aside className="info-window info-session" aria-label="Скидки на время">
        <div className="info-title">
          <span className="info-mark" aria-hidden="true">
            i
          </span>
          <strong>Скидки на время</strong>
        </div>
        <p>
          «{PROMO_TITLE}» в 10:00 и 16:00 — скидка −{PROMO_DISCOUNT * 100}%. Размер задаёт маркетинг.
        </p>
      </aside>
    );
  }

  return (
    <aside className="info-window info-hot" aria-label="Горящая сессия">
      <div className="info-title">
        <BoltIcon />
        <strong>Горящая сессия</strong>
      </div>
      <p>Молнией отмечено время со скидкой.</p>
    </aside>
  );
}

/** Старый подробный текст про скидки — для экранов вне календаря записи. */
export function DiscountDetails({ startsAt }: { startsAt?: string | null }) {
  const reason = startsAt ? discountReason(startsAt) : null;
  return (
    <aside className="info-window" aria-label="Скидки на время">
      <div className="info-title">
        <span className="info-mark" aria-hidden="true">
          i
        </span>
        <strong>Скидки на время</strong>
      </div>
      <p>
        Молния — горящая сессия, меньше {HOT_WINDOW_HOURS} часов, −{HOT_DISCOUNT * 100}%.
      </p>
      <p>
        Зелёные окна — «{PROMO_TITLE}», 10:00 и 16:00, −{PROMO_DISCOUNT * 100}%. Размер задаёт
        маркетинг.
      </p>
      {reason && <p className="info-reason">{reason}</p>}
    </aside>
  );
}
