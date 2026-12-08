import { useState } from "react";
import { Avatar } from "./Avatar";
import { reviewsFor } from "../data/psychologists";
import { FORMAT_LABELS, LANGUAGE_LABELS, formatMoney, plural, years } from "../lib/labels";
import type { Psychologist, Slot } from "../types";

type Props = {
  psy: Psychologist;
  /** Почему психолог в подборке не в первой очереди. */
  reason?: string;
  /** Темы клиента — подсвечиваем совпадения. */
  highlight?: string[];
  /** undefined — ещё ищем; null — окон нет. */
  nearest?: Slot | null;
  favorite: boolean;
  onFavorite: () => void;
  /** Отмечен для сравнения; undefined — сравнение на этом экране не показываем. */
  comparing?: boolean;
  onCompare?: () => void;
  onPick: () => void;
  /** Текст главной кнопки; по умолчанию «Выбрать время». */
  actionLabel?: string;
  /** Строка вместо «Ближайшее окно», например «Свободна в выбранное время». */
  note?: string;
  /** Посмотреть другие окна этого психолога. */
  onOtherTime?: () => void;
  /** slide — карточка карусели подборки: цена сверху, мало признаков. */
  layout?: "list" | "slide";
  /** Цена со скидкой. Если меньше обычной, обычную показываем зачёркнутой. */
  priceNow?: number;
  /** Карточка в фокусе карусели: оранжевая обводка. */
  focused?: boolean;
  /** Открыть страницу психолога. Без него «Посмотреть профиль» раскрывает профиль в карточке. */
  onProfile?: () => void;
};

/** Карточка психолога: коротко в списке, по «Подробнее» — образование, языки, отзывы. */
export function PsyCard({
  psy,
  reason,
  highlight = [],
  nearest,
  favorite,
  onFavorite,
  comparing,
  onCompare,
  onPick,
  actionLabel = "Выбрать время",
  note,
  onOtherTime,
  layout = "list",
  priceNow,
  focused = false,
  onProfile,
}: Props) {
  const [open, setOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const topics = [...psy.topics].sort(
    (a, b) => Number(highlight.includes(b)) - Number(highlight.includes(a)),
  );
  const slide = layout === "slide";
  /** Карусель подборки открывает отдельную страницу; каталог по-прежнему раскрывает карточку. */
  const usePage = !!onProfile;
  const chips = [
    ...psy.languages.map((lang) => ({ key: lang, label: LANGUAGE_LABELS[lang], on: false })),
    ...topics.map((topic) => ({ key: topic, label: topic, on: highlight.includes(topic) })),
  ];
  const visible = slide && (usePage || !tagsOpen) ? chips.slice(0, 4) : chips;
  const hidden = chips.length - visible.length;
  const sale = priceNow != null && priceNow < psy.price ? priceNow : null;

  return (
    <div className={`card static psy-card ${slide ? "slide" : ""} ${focused ? "is-focus" : ""}`}>
      {slide && (
        <div className="price-corner">
          {sale != null && <s>{formatMoney(psy.price)}</s>}
          <strong>{formatMoney(sale ?? psy.price)}</strong>
        </div>
      )}
      <div className="row" style={{ alignItems: "center", marginBottom: 10 }}>
        <Avatar name={psy.name} src={psy.photo} />
        <div className="grow">
          <strong>{psy.name}</strong>
          <div className="hint">
            {psy.method} · опыт {years(psy.experienceYears)}
          </div>
          <div className="rating">
            ★ {psy.rating.toFixed(1)}{" "}
            <span className="hint">
              · {psy.reviews} {plural(psy.reviews, ["отзыв", "отзыва", "отзывов"])} · {years(psy.age)}
            </span>
          </div>
        </div>
        <button
          className={`fav ${favorite ? "on" : ""}`}
          aria-pressed={favorite}
          aria-label={favorite ? "Убрать из избранного" : "В избранное"}
          onClick={onFavorite}
        >
          {favorite ? "♥" : "♡"}
        </button>
      </div>

      {reason && <div className={slide ? "gap-tag" : "warn"}>{reason}</div>}

      <div className="badges">
        {visible.map((chip) => (
          <span key={chip.key} className={`badge ${slide ? "ghost" : ""} ${chip.on ? "paid" : ""}`}>
            {chip.label}
          </span>
        ))}
        {hidden > 0 && (
          <button
            type="button"
            className="badge more"
            onClick={() => (onProfile ? onProfile() : setTagsOpen(true))}
          >
            ещё
          </button>
        )}
      </div>

      {open && !usePage && (
        <div className="psy-more">
          <p>{psy.about}</p>
          <dl className="facts">
            <div>
              <dt>Дипломы и сертификаты</dt>
              <dd>{psy.education}</dd>
            </div>
            <div>
              <dt>Языки</dt>
              <dd>{psy.languages.map((l) => LANGUAGE_LABELS[l]).join(", ")}</dd>
            </div>
            <div>
              <dt>Форматы</dt>
              <dd>{psy.formats.map((f) => FORMAT_LABELS[f]).join(", ")}</dd>
            </div>
          </dl>
          <div className="queue-title" style={{ marginTop: 4 }}>
            Отзывы
          </div>
          {reviewsFor(psy).map((r) => (
            <blockquote key={r.text} className="review">
              <span className="review-stars" aria-label={`${r.rating} из 5`}>
                {"★".repeat(r.rating)}
              </span>
              {r.text}
              <cite>{r.author}</cite>
            </blockquote>
          ))}
        </div>
      )}
      <button
        type="button"
        className="link-btn profile-link"
        onClick={() => (onProfile ? onProfile() : setOpen(!open))}
      >
        {open && !usePage ? "Свернуть профиль" : "Посмотреть профиль"}
      </button>

      {!slide && (
      <div className="hint" style={{ margin: "8px 0 0" }}>
        {note ??
          (nearest === undefined
            ? "Ищем ближайшее окно…"
            : nearest
              ? `Ближайшее окно: ${nearest.label}`
              : "Свободных окон в ближайшие недели нет")}
        {onOtherTime && (
          <>
            {" · "}
            <button className="link-btn inline" onClick={onOtherTime}>
              другое время
            </button>
          </>
        )}
      </div>
      )}
      {!slide && (
      <div className="header" style={{ marginTop: 12 }}>
        <span className="hint">Сессия 50 мин</span>
        <strong>{formatMoney(sale ?? psy.price)}</strong>
      </div>
      )}
      {onCompare && (
        <label className="compare-check" style={{ marginBottom: 8 }}>
          <input type="checkbox" checked={!!comparing} onChange={onCompare} />
          Сравнить
        </label>
      )}
      <button className="btn" onClick={onPick} disabled={!note && nearest === null}>
        {actionLabel}
      </button>
    </div>
  );
}
