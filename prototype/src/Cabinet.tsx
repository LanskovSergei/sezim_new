import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode, UIEvent } from "react";
import { FREE_CANCEL_HOURS, api, hoursUntil } from "./api/client";
import { BookingCard } from "./components/BookingCard";
import { Avatar } from "./components/Avatar";
import { ChatThread } from "./components/ChatThread";
import { psychologists } from "./data/psychologists";
import {
  PAYMENT_LABELS,
  formatDay,
  formatMoney,
  formatTime,
  quizSummary,
  userLabel,
} from "./lib/labels";
import type { Booking, ChatMessage, MoodEntry, Psychologist, Quiz, User } from "./types";
import "./cabinet-sections.css";

type Tab = "sessions" | "chats" | "payments" | "profile";

type Dialog = {
  id: string;
  name: string;
  psy: Psychologist | undefined;
  thread: ChatMessage[];
  last: ChatMessage | undefined;
};

type Props = {
  user: User;
  bookings: Booking[];
  /** Анкета аккаунта; null, если пользователь её ещё не проходил. */
  quiz: Quiz | null;
  favorites: string[];
  /** Записаться к конкретному психологу: своему или из избранного. */
  onBookWith: (psy: Psychologist) => void;
  /** Подобрать другого психолога: подборка по анкете или анкета. */
  onFindPsychologist: () => void;
  onOpenFavorites: () => void;
  onAddPhone: () => void;
  /** Для клиентского аккаунта психолога — вернуться в кабинет специалиста. */
  onSwitchToTherapist: () => void;
  onEditQuiz: () => void;
  onUserChange: (user: User) => void;
  onLogout: () => void;
  /** Сообщение после действия, например «Сессия перенесена». */
  notice?: string;
  onDismissNotice: () => void;
  onCancel: (booking: Booking) => Promise<void>;
  onReschedule: (booking: Booking) => void;
  onEnterRoom: (booking: Booking) => void;
};

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  {
    id: "sessions",
    label: "Сессии",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </>
    ),
  },
  {
    id: "chats",
    label: "Чаты",
    icon: <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />,
  },
  {
    id: "payments",
    label: "Платежи",
    icon: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="3" />
        <path d="M2 10h20" />
      </>
    ),
  },
  {
    id: "profile",
    label: "Профиль",
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
      </>
    ),
  },
];

export function Cabinet({
  user,
  bookings,
  quiz,
  favorites,
  onBookWith,
  onFindPsychologist,
  onOpenFavorites,
  onAddPhone,
  onSwitchToTherapist,
  onEditQuiz,
  onUserChange,
  onLogout,
  notice,
  onDismissNotice,
  onCancel,
  onReschedule,
  onEnterRoom,
}: Props) {
  const [tab, setTab] = useState<Tab>("sessions");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [typing, setTyping] = useState<string[]>([]);
  const pendingReplies = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    api.messages(user.id).then((list) => {
      if (active) setMessages(list);
    });
    return () => {
      active = false;
    };
  }, [user.id]);

  /** Диалог есть с каждым психологом, к которому пользователь записывался. */
  const dialogs = useMemo<Dialog[]>(() => {
    const names = new Map<string, string>();
    for (const booking of bookings) {
      if (!names.has(booking.psychologistId)) {
        names.set(booking.psychologistId, booking.psychologistName);
      }
    }
    return [...names.entries()]
      .map(([id, name]) => {
        const thread = messages.filter((m) => m.psychologistId === id);
        const last: ChatMessage | undefined = thread[thread.length - 1];
        return { id, name, psy: psychologists.find((p) => p.id === id), thread, last };
      })
      .sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
  }, [bookings, messages]);

  const open = dialogs.find((d) => d.id === openId);

  function openChat(psychologistId: string) {
    setOpenId(psychologistId);
    setTab("chats");
  }

  async function send(psychologistId: string, text: string) {
    await api.sendMessage(user.id, psychologistId, text);
    setMessages(await api.messages(user.id));

    // Один шаблонный ответ на серию сообщений, пока предыдущий ещё «печатается».
    if (pendingReplies.current.has(psychologistId)) return;
    pendingReplies.current.add(psychologistId);
    setTyping((ids) => [...ids, psychologistId]);
    try {
      await api.awaitReply(user.id, psychologistId);
    } finally {
      pendingReplies.current.delete(psychologistId);
      setTyping((ids) => ids.filter((id) => id !== psychologistId));
    }
    setMessages(await api.messages(user.id));
  }

  if (tab === "chats" && open) {
    return (
      <div className="cabinet">
        <ChatThread
          title={open.name}
          subtitle={open.psy?.method}
          avatar={open.psy?.photo}
          thread={open.thread}
          self="client"
          typingLabel={typing.includes(open.id) ? `${open.name} печатает…` : undefined}
          emptyText="Здесь можно задать вопрос психологу до сессии или между встречами."
          onBack={() => setOpenId(null)}
          onSend={(text) => send(open.id, text)}
        />
      </div>
    );
  }

  return (
    <div className="cabinet">
      <div className="cabinet-body">
        {tab === "sessions" && (
          <SessionsTab
            user={user}
            bookings={bookings}
            notice={notice}
            onDismissNotice={onDismissNotice}
            onChat={openChat}
            favorites={favorites}
            onBookWith={onBookWith}
            onOpenFavorites={onOpenFavorites}
            onFindPsychologist={onFindPsychologist}
            onCancel={onCancel}
            onReschedule={onReschedule}
            onEnterRoom={onEnterRoom}
          />
        )}
        {tab === "chats" && (
          <ChatsTab
            dialogs={dialogs}
            onOpen={setOpenId}
            onFindPsychologist={onFindPsychologist}
          />
        )}
        {tab === "payments" && <PaymentsTab bookings={bookings} />}
        {tab === "profile" && (
          <ProfileTab
            user={user}
            quiz={quiz}
            onEditQuiz={onEditQuiz}
            onUserChange={onUserChange}
            onAddPhone={onAddPhone}
            onSwitchToTherapist={onSwitchToTherapist}
            onLogout={onLogout}
          />
        )}
      </div>
      <nav className="tabbar">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`tab ${tab === item.id ? "on" : ""}`}
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
          >
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {item.icon}
            </svg>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function SessionsTab({
  user,
  bookings,
  notice,
  onDismissNotice,
  onChat,
  favorites,
  onBookWith,
  onOpenFavorites,
  onFindPsychologist,
  onCancel,
  onReschedule,
  onEnterRoom,
}: {
  user: User;
  bookings: Booking[];
  notice?: string;
  onDismissNotice: () => void;
  onChat: (psychologistId: string) => void;
  favorites: string[];
  onBookWith: (psy: Psychologist) => void;
  onOpenFavorites: () => void;
  onFindPsychologist: () => void;
  onCancel: (booking: Booking) => Promise<void>;
  onReschedule: (booking: Booking) => void;
  onEnterRoom: (booking: Booking) => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [sectionIndex, setSectionIndex] = useState(0);
  const sectionsRef = useRef<HTMLDivElement>(null);

  const { upcoming, past, cancelled } = useMemo(() => {
    const now = Date.now();
    const time = (b: Booking) => new Date(b.startsAt).getTime();
    const paid = bookings.filter((b) => b.status === "paid");
    return {
      upcoming: paid.filter((b) => time(b) >= now).sort((a, b) => time(a) - time(b)),
      past: paid.filter((b) => time(b) < now).sort((a, b) => time(b) - time(a)),
      cancelled: bookings.filter((b) => b.status === "cancelled"),
    };
  }, [bookings]);

  /** «Свой» психолог — к кому была последняя оплаченная запись. */
  const mine = useMemo(() => {
    const last = [...bookings]
      .filter((b) => b.status === "paid")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return last ? psychologists.find((p) => p.id === last.psychologistId) : undefined;
  }, [bookings]);
  const favoriteList = psychologists.filter((p) => favorites.includes(p.id) && p.id !== mine?.id);

  const sectionIds = useMemo(() => {
    const ids = ["upcoming", "past"];
    if (cancelled.length > 0) ids.push("cancelled");
    ids.push("favorites", "mood");
    return ids;
  }, [cancelled.length]);

  function onSectionsScroll(event: UIEvent<HTMLDivElement>) {
    const node = event.currentTarget;
    const card = node.querySelector(".cab-section") as HTMLElement | null;
    if (!card) return;
    const step = card.offsetWidth + 12;
    if (step <= 0) return;
    const next = Math.round(node.scrollLeft / step);
    setSectionIndex(Math.max(0, Math.min(sectionIds.length - 1, next)));
  }

  function goToSection(index: number) {
    const node = sectionsRef.current;
    const card = node?.querySelector(".cab-section") as HTMLElement | null;
    if (!node || !card) return;
    const step = card.offsetWidth + 12;
    node.scrollTo({ left: step * index, behavior: "smooth" });
    setSectionIndex(index);
  }

  function renderUpcomingCard(booking: Booking) {
    const free = hoursUntil(booking) >= FREE_CANCEL_HOURS;
    return (
      <BookingCard key={booking.id} booking={booking}>
        {confirmId === booking.id ? (
          <div className="confirm">
            <strong>Отменить сессию?</strong>
            <span className="hint">
              {free
                ? `До начала больше 24 часов: вернём ${formatMoney(booking.amount)} на карту.`
                : "До начала меньше 24 часов: по условиям оплата не возвращается."}
            </span>
            <div className="row">
              <button
                className="btn small"
                onClick={async () => {
                  await onCancel(booking);
                  setConfirmId(null);
                }}
              >
                Отменить запись
              </button>
              <button className="btn secondary small" onClick={() => setConfirmId(null)}>
                Оставить
              </button>
            </div>
          </div>
        ) : (
          <>
            <button className="btn small" onClick={() => onEnterRoom(booking)}>
              Войти в комнату
            </button>
            <button
              className="btn secondary small"
              disabled={!free}
              title={free ? undefined : "Перенос возможен не позже чем за 24 часа"}
              onClick={() => onReschedule(booking)}
            >
              Перенести
            </button>
            <button className="btn secondary small" onClick={() => setConfirmId(booking.id)}>
              Отменить
            </button>
            <button
              className="btn secondary small"
              onClick={() => onChat(booking.psychologistId)}
            >
              Чат
            </button>
          </>
        )}
      </BookingCard>
    );
  }

  return (
    <>
      <p className="eyebrow">Личный кабинет</p>
      <h2>Мои сессии</h2>
      <p className="hint">
        {user.name ? `${user.name} · ${userLabel(user)}` : userLabel(user)}
      </p>

      {notice && (
        <div className="notice">
          <span className="grow">{notice}</span>
          <button className="chat-back" onClick={onDismissNotice} aria-label="Скрыть">
            ×
          </button>
        </div>
      )}

      <div className="book-block">
        {mine ? (
          <>
            <button className="btn" onClick={() => onBookWith(mine)}>
              Записаться к {dative(mine)}
            </button>
            <button className="btn secondary" onClick={onFindPsychologist}>
              Другой психолог
            </button>
          </>
        ) : (
          <button className="btn" onClick={onFindPsychologist}>
            Подобрать психолога
          </button>
        )}
      </div>

      <div className="cab-sections-wrap">
        <div
          ref={sectionsRef}
          className="cab-sections"
          onScroll={onSectionsScroll}
          aria-label="Разделы сессий"
        >
          <section className="cab-section" aria-label="Ближайшие">
            <div className="cab-section-head">
              <h3 className="cab-section-title">
                <span className="cab-section-glyph" aria-hidden="true">
                  →
                </span>
                Ближайшие
              </h3>
            </div>
            <div className="cab-section-body">
              {upcoming.length === 0 ? (
                <div className="cab-empty">
                  <p className="cab-empty-lead">Пока нет записей</p>
                  <p>Подберите специалиста по анкете — ближайшая сессия появится здесь.</p>
                </div>
              ) : (
                upcoming.map(renderUpcomingCard)
              )}
            </div>
          </section>

          <section className="cab-section" aria-label="Прошедшие">
            <div className="cab-section-head">
              <h3 className="cab-section-title">
                <span className="cab-section-glyph" aria-hidden="true">
                  ✓
                </span>
                Прошедшие
              </h3>
            </div>
            <div className="cab-section-body">
              {past.length === 0 ? (
                <div className="cab-empty">
                  <p className="cab-empty-lead">Здесь будут завершённые сессии</p>
                  <p>После первой встречи появится история и кнопка написать психологу.</p>
                </div>
              ) : (
                past.map((booking) => (
                  <BookingCard key={booking.id} booking={booking} past>
                    <button
                      className="btn secondary small"
                      onClick={() => onChat(booking.psychologistId)}
                    >
                      Написать психологу
                    </button>
                  </BookingCard>
                ))
              )}
            </div>
          </section>

          {cancelled.length > 0 && (
            <section className="cab-section" aria-label="Отменённые">
              <div className="cab-section-head">
                <h3 className="cab-section-title">
                  <span className="cab-section-glyph" aria-hidden="true">
                    ×
                  </span>
                  Отменённые
                </h3>
              </div>
              <div className="cab-section-body">
                {cancelled.map((booking) => (
                  <BookingCard key={booking.id} booking={booking} />
                ))}
              </div>
            </section>
          )}

          <section className="cab-section" aria-label="Избранные психологи">
            <div className="cab-section-head">
              <h3 className="cab-section-title">
                <span className="cab-section-glyph" aria-hidden="true">
                  ★
                </span>
                Избранные
              </h3>
              <button className="cab-section-link" onClick={onOpenFavorites}>
                Каталог →
              </button>
            </div>
            <div className="cab-section-body">
              {favoriteList.length === 0 ? (
                <div className="cab-empty">
                  <p className="cab-empty-lead">Пока пусто</p>
                  <p>Отмечайте ♡ в каталоге — здесь соберётся ваша подборка.</p>
                </div>
              ) : (
                <div className="cab-fav-strip">
                  {favoriteList.map((psy) => (
                    <div key={psy.id} className="cab-fav-card">
                      <Avatar name={psy.name} src={psy.photo} size="small" />
                      <strong>{psy.name}</strong>
                      <span className="hint">{formatMoney(psy.price)}</span>
                      <button className="btn secondary small" onClick={() => onBookWith(psy)}>
                        Записаться
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="cab-section" aria-label="Дневник состояния">
            <div className="cab-section-head">
              <h3 className="cab-section-title">
                <span className="cab-section-glyph" aria-hidden="true">
                  ◐
                </span>
                Дневник состояния
              </h3>
            </div>
            <div className="cab-section-body">
              <MoodDiary user={user} />
            </div>
          </section>
        </div>

        <div className="cab-dots" role="tablist" aria-label="Позиция карусели">
          {sectionIds.map((id, index) => (
            <button
              key={id}
              type="button"
              className={`cab-dot ${sectionIndex === index ? "on" : ""}`}
              aria-label={`Раздел ${index + 1} из ${sectionIds.length}`}
              aria-current={sectionIndex === index ? "true" : undefined}
              onClick={() => goToSection(index)}
            />
          ))}
          <span className="cab-dots-count">
            {sectionIndex + 1}/{sectionIds.length}
          </span>
        </div>
      </div>
    </>
  );
}

function ChatsTab({
  dialogs,
  onOpen,
  onFindPsychologist,
}: {
  dialogs: Dialog[];
  onOpen: (psychologistId: string) => void;
  onFindPsychologist: () => void;
}) {
  return (
    <>
      <h2>Чаты</h2>
      {dialogs.length === 0 && (
        <>
          <p>Чат с психологом откроется после записи на первую сессию.</p>
          <button className="btn mt-auto" onClick={onFindPsychologist}>
            Подобрать психолога
          </button>
        </>
      )}
      {dialogs.map((dialog) => (
        <button key={dialog.id} className="dialog" onClick={() => onOpen(dialog.id)}>
          <Avatar name={dialog.name} src={dialog.psy?.photo} />
          <span className="dialog-text">
            <span className="dialog-top">
              <strong>{dialog.name}</strong>
              {dialog.last && (
                <span className="hint">{formatTime(dialog.last.createdAt)}</span>
              )}
            </span>
            <span className="dialog-preview">
              {dialog.last
                ? `${dialog.last.from === "client" ? "Вы: " : ""}${dialog.last.text}`
                : "Напишите первое сообщение"}
            </span>
          </span>
        </button>
      ))}
    </>
  );
}

function PaymentsTab({ bookings }: { bookings: Booking[] }) {
  const total = bookings.reduce((sum, b) => sum + b.amount - (b.refund ?? 0), 0);
  const paidCount = bookings.filter((b) => b.status === "paid").length;
  const payments = [...bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <h2>Платежи</h2>
      <div className="card static">
        <div className="hint">Оплачено всего</div>
        <div className="total">{formatMoney(total)}</div>
        <div className="hint">Сессий оплачено: {paidCount}</div>
      </div>

      <div className="queue-title">История</div>
      {payments.length === 0 && <p>Платежей пока нет.</p>}
      {payments.map((booking) => (
        <div key={booking.id} className="card static">
          <div className="header" style={{ marginBottom: 4 }}>
            <strong>Сессия · {booking.psychologistName}</strong>
            <strong>{formatMoney(booking.amount)}</strong>
          </div>
          <div className="header" style={{ marginBottom: 0 }}>
            <span className="hint">
              {formatDay(booking.createdAt)}, {formatTime(booking.createdAt)} ·{" "}
              {PAYMENT_LABELS[booking.method]}
            </span>
            {booking.refund ? (
              <span className="badge end">Возврат {formatMoney(booking.refund)}</span>
            ) : (
              <span className="badge end paid">Оплачено</span>
            )}
          </div>
        </div>
      ))}
    </>
  );
}

function ProfileTab({
  user,
  quiz,
  onEditQuiz,
  onUserChange,
  onAddPhone,
  onSwitchToTherapist,
  onLogout,
}: {
  user: User;
  quiz: Quiz | null;
  onEditQuiz: () => void;
  onUserChange: (user: User) => void;
  onAddPhone: () => void;
  onSwitchToTherapist: () => void;
  onLogout: () => void;
}) {
  const code = api.referralCode(user);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const [name, setName] = useState(user.name ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    onUserChange(
      await api.updateProfile(user.id, { name: name.trim(), email: email.trim() }),
    );
    setSaved(true);
  }

  return (
    <>
      <h2>Профиль</h2>

      <form className="card static" onSubmit={save}>
        <label className="field">
          <span className="hint">Имя</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            placeholder="Как к вам обращаться"
          />
        </label>
        <label className="field">
          <span className="hint">Email для чеков</span>
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSaved(false);
            }}
            placeholder="name@example.com"
          />
        </label>
        <div className="row" style={{ alignItems: "center" }}>
          <button className="btn small">Сохранить</button>
          {saved && <span className="hint">Сохранено</span>}
        </div>
      </form>

      {(user.ownerPsychologistId || user.psychologistId) && (
        <div className="notice">
          <span className="grow">
            Это ваш клиентский аккаунт: коллеги видят вас как обычного клиента.
          </span>
          <button className="btn small" onClick={onSwitchToTherapist}>
            Кабинет психолога
          </button>
        </div>
      )}

      <div className="queue-title">Вход и телефон</div>
      <div className="card static">
        <div>{userLabel(user)}</div>
        {user.phone ? (
          <div className="hint">Телефон +7 {user.phone} подтверждён</div>
        ) : (
          <div className="header" style={{ marginTop: 8, marginBottom: 0 }}>
            <span className="hint">Телефон не привязан — без него не восстановить доступ</span>
            <button className="btn secondary small" onClick={onAddPhone}>
              Добавить
            </button>
          </div>
        )}
      </div>

      <div className="queue-title">Пригласить друга</div>
      <div className="card static referral">
        <p style={{ marginBottom: 10 }}>
          Другу — скидка <strong>1 000 ₽</strong> на первую сессию, вам —{" "}
          <strong>500 ₽</strong> на баланс, когда он её пройдёт.
        </p>
        <div className="header" style={{ marginBottom: 0 }}>
          <code className="promo">{code}</code>
          <button className="btn secondary small" onClick={copy}>
            {copied ? "Скопировано" : "Скопировать"}
          </button>
        </div>
      </div>

      <div className="queue-title">Анкета</div>
      <div className="card static">
        {quiz ? (
          <dl className="facts">
            {quizSummary(quiz).map(([question, answer]) => (
              <div key={question}>
                <dt>{question}</dt>
                <dd>{answer}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>Анкета ещё не заполнена.</p>
        )}
        <button className="btn secondary small" onClick={onEditQuiz}>
          {quiz ? "Изменить анкету" : "Пройти анкету"}
        </button>
      </div>

      <button className="btn ghost" style={{ marginTop: 8 }} onClick={onLogout}>
        Выйти
      </button>
    </>
  );
}

const MOOD_LABELS = ["Очень плохо", "Плохо", "Нормально", "Хорошо", "Отлично"];

/** Дневник состояния: отметка за день и график последних двух недель. */
function MoodDiary({ user }: { user: User }) {
  const [entries, setEntries] = useState<MoodEntry[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let active = true;
    api.moods(user.id).then((list) => {
      if (active) setEntries(list);
    });
    return () => {
      active = false;
    };
  }, [user.id]);

  const todayValue = entries.find((e) => e.date === today)?.value;
  const recent = entries.slice(-14);

  return (
    <>
      <p className="cab-mood-prompt">Как вы сегодня?</p>
      <p className="cab-mood-hint">Психолог увидит динамику перед сессией.</p>
      <div className="cab-mood-scale" role="radiogroup" aria-label="Самочувствие сегодня">
        {MOOD_LABELS.map((label, i) => (
          <button
            key={label}
            type="button"
            className={todayValue === i + 1 ? "on" : ""}
            aria-label={label}
            title={label}
            onClick={async () => setEntries(await api.saveMood(user.id, i + 1))}
          >
            <span className="cab-mood-num">{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="cab-mood-ends" aria-hidden="true">
        <span>Очень плохо</span>
        <span>Отлично</span>
      </div>
      {recent.length > 0 && (
        <div className="cab-mood-chart" aria-label="Динамика за последние дни">
          {recent.map((e) => (
            <span key={e.date} title={`${formatDay(e.date)}: ${MOOD_LABELS[e.value - 1]}`}>
              <i style={{ height: `${e.value * 20}%` }} className={e.date === today ? "now" : ""} />
            </span>
          ))}
        </div>
      )}
    </>
  );
}

/** Имя в дательном падеже для «Записаться к …»: Анне, Тимуру, Алексею, Айгерим. */
function dative(psy: Psychologist): string {
  const name = psy.name.split(" ")[0];
  if (psy.gender === "female") return /[ая]$/.test(name) ? `${name.slice(0, -1)}е` : name;
  if (name.endsWith("й")) return `${name.slice(0, -1)}ю`;
  return `${name}у`;
}
