import { Avatar } from "../components/Avatar";
import { Brand } from "../components/Brand";
import { reviewsFor } from "../data/psychologists";
import { FORMAT_LABELS, LANGUAGE_LABELS, formatMoney, plural, years } from "../lib/labels";
import type { Psychologist } from "../types";
import "./PsychologistPage.css";

type Props = {
  psy: Psychologist;
  /** Темы клиента — подсвечиваем совпадения, как на карточке. */
  highlight?: string[];
  /** Цена с карточки, с которой открыли страницу. Если меньше обычной, обычную зачёркиваем. */
  priceNow?: number;
  /** Выбранное окно, например «ср, 9 декабря, 10:00»; без него показываем только цену. */
  slotLabel?: string;
  /** Пояснение с карточки подборки: «Может подойти: …». */
  reason?: string;
  favorite: boolean;
  onFavorite: () => void;
  /** Номер шага в шапке; без него шапка только с логотипом. */
  brandStep?: 1 | 2 | 3;
  actionLabel: string;
  onPick: () => void;
};

/** Страница психолога: всё, что есть в анкете специалиста, и отзывы. Назад — свайп вправо. */
export function PsychologistPage({
  psy,
  highlight = [],
  priceNow,
  slotLabel,
  reason,
  favorite,
  onFavorite,
  brandStep,
  actionLabel,
  onPick,
}: Props) {
  const topics = [...psy.topics].sort(
    (a, b) => Number(highlight.includes(b)) - Number(highlight.includes(a)),
  );
  const matched = topics.some((topic) => highlight.includes(topic));
  const sale = priceNow != null && priceNow < psy.price ? priceNow : null;
  const education = psy.education
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
  const reviews = psy.reviews > 0 ? reviewsFor(psy) : [];
  const reviewsWord = plural(psy.reviews, ["отзыв", "отзыва", "отзывов"]);

  return (
    <div className="screen swipeable psy-page">
      <div className="screen-scroll">
        <Brand step={brandStep} />

        <div className="psy-page-head">
          <Avatar name={psy.name} src={psy.photo} />
          <div className="grow">
            <h2>{psy.name}</h2>
            <div className="hint">
              {psy.method} · опыт {years(psy.experienceYears)}
            </div>
            <div className="psy-page-rating">
              ★ {psy.rating.toFixed(1)}{" "}
              <span className="hint">
                · {psy.reviews} {reviewsWord} · {years(psy.age)}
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

        {reason && <div className="gap-tag">{reason}</div>}

        <div className="card static psy-page-price">
          <div>
            <strong>Сессия 50 мин</strong>
            {slotLabel && <div className="hint">{slotLabel}</div>}
          </div>
          <div className="psy-page-sum">
            {sale != null && <s>{formatMoney(psy.price)}</s>}
            <strong>{formatMoney(sale ?? psy.price)}</strong>
          </div>
        </div>

        <h3 className="queue-title">О себе</h3>
        {psy.about ? (
          <p className="psy-page-text">{psy.about}</p>
        ) : (
          <p className="hint psy-page-empty">Психолог пока не рассказал о себе.</p>
        )}

        <h3 className="queue-title">С чем работает</h3>
        {topics.length > 0 ? (
          <>
            <div className="badges">
              {topics.map((topic) => (
                <span key={topic} className={`badge ${highlight.includes(topic) ? "paid" : ""}`}>
                  {topic}
                </span>
              ))}
            </div>
            {matched && <p className="hint psy-page-legend">Зелёным отмечены темы из вашего запроса.</p>}
          </>
        ) : (
          <p className="hint psy-page-empty">Темы пока не указаны.</p>
        )}

        <h3 className="queue-title">Формат и язык</h3>
        <dl className="facts">
          <div>
            <dt>Форматы</dt>
            <dd>{psy.formats.map((format) => FORMAT_LABELS[format]).join(", ") || "не указаны"}</dd>
          </div>
          <div>
            <dt>Языки</dt>
            <dd>{psy.languages.map((lang) => LANGUAGE_LABELS[lang]).join(", ") || "не указаны"}</dd>
          </div>
        </dl>

        <h3 className="queue-title">Образование</h3>
        {education.length > 0 ? (
          <ul className="psy-page-list">
            {education.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="hint psy-page-empty">Сведения об образовании пока не добавлены.</p>
        )}

        <h3 className="queue-title">Отзывы</h3>
        {reviews.length > 0 ? (
          <>
            <p className="psy-page-summary">
              <strong>★ {psy.rating.toFixed(1)}</strong> · {psy.reviews} {reviewsWord}
              {reviews.length < psy.reviews && (
                <span className="hint"> · показаны последние {reviews.length}</span>
              )}
            </p>
            {reviews.map((review, index) => {
              const stars = Math.max(0, Math.min(5, Math.round(review.rating)));
              return (
                <article key={`${review.author}-${index}`} className="psy-page-review">
                  <div className="psy-page-review-top">
                    <strong>{review.author}</strong>
                    <span className="psy-page-stars" aria-label={`Оценка ${stars} из 5`}>
                      <span aria-hidden="true">
                        {"★".repeat(stars)}
                        {"☆".repeat(5 - stars)}
                      </span>{" "}
                      {stars}
                    </span>
                  </div>
                  <p>{review.text}</p>
                </article>
              );
            })}
          </>
        ) : (
          <p className="hint psy-page-empty">
            Отзывов пока нет. Они появятся после первых сессий.
          </p>
        )}
      </div>

      <div className="dock">
        <button className="btn" onClick={onPick}>
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
