import { useEffect, useMemo, useRef, useState } from "react";
import { Cabinet } from "./Cabinet";
import { PsychologistCabinet } from "./PsychologistCabinet";
import { Catalog } from "./screens/Catalog";
import { SlotPicker } from "./screens/SlotPicker";
import { VideoRoom } from "./screens/VideoRoom";
import { Avatar } from "./components/Avatar";
import { BookingCard } from "./components/BookingCard";
import { Brand } from "./components/Brand";
import logo from "./assets/sezim-logo.png";
import chair from "./assets/home-chair.png";
import { PsyCard } from "./components/PsyCard";
import { ProviderMark } from "./components/ProviderMark";
import { TOPIC_GROUPS, UNSURE, psychologists } from "./data/psychologists";
import { DEMO_DEACTIVATED_EMAIL, DEMO_PSYCHOLOGIST_EMAIL, api } from "./api/client";
import {
  AGE_OPTIONS,
  BUDGET_OPTIONS,
  GENDER_OPTIONS,
  OTP_CHANNELS,
  PAYMENT_OPTIONS,
  PROVIDERS,
  formatMoney,
  plural,
} from "./lib/labels";
import type { ExternalProvider } from "./lib/labels";
import { discountReason, slotPrice } from "./lib/availability";
import { matchPsychologists } from "./lib/match";
import { OFFER_TARGET, offerFor } from "./lib/offer";
import { nearestSlot } from "./lib/slot";
import { freeAt, loadAvailability } from "./lib/pool";
import { PsychologistPage } from "./screens/PsychologistPage";
import { TimeFirst } from "./screens/TimeFirst";
import type {
  Booking,
  Format,
  MatchResult,
  OtpChannel,
  PaymentMethod,
  Psychologist,
  Quiz,
  Slot,
  User,
} from "./types";

type Step =
  | "landing"
  | "quiz1"
  | "quiz2"
  | "quiz3"
  | "auth"
  | "otp"
  | "time"
  | "matches"
  | "profile"
  | "catalog"
  | "slot"
  | "checkout"
  | "paid"
  | "addPhone"
  | "cabinet"
  | "reschedule"
  | "video"
  | "therapist";

/** Страница психолога, открытая с карточки подборки. */
type ProfileView = {
  psy: Psychologist;
  /** Цена с карточки: на странице показываем её же, не пересчитываем. */
  priceNow: number;
  /** Пояснение с карточки: «Может подойти: …». */
  reason?: string;
  /** Окно подборки, из которой открыли страницу: по нему возвращаем карусель к этой карточке. */
  startsAt: string;
};

/** Кто и с кем входит в видеокомнату. */
type Room = {
  booking: Booking;
  role: "client" | "psychologist";
  peerName: string;
};

const FIRST_SESSION_DISCOUNT = 500;
const MAX_TOPICS = 5;
/** 1 балл = 1 ₽. Оплата в рублях, баланс сессий — в баллах. */
const POINT_RUB = 1;
const TOPUP_DEFAULT = 3000;
const TOPUP_MAX = 15000;

function bonusPoints(rubles: number): number {
  if (rubles >= 10000) return Math.round(rubles * 0.15);
  if (rubles >= 5000) return Math.round(rubles * 0.1);
  return 0;
}

const emptyQuiz: Quiz = {
  format: "individual",
  topics: [],
  story: "",
  gender: null,
  age: null,
  budget: null,
};

type Place = "kz" | "uz" | "kg" | "rf" | "tr";

/** Страна присутствия без выбора на экране. Русский — язык приложения, не страна. */
function detectPlace(): Place {
  const lang = (typeof navigator !== "undefined" ? navigator.language : "").toLowerCase();
  if (lang.startsWith("kk") || lang.includes("-kz")) return "kz";
  if (lang.startsWith("uz")) return "uz";
  if (lang.startsWith("ky")) return "kg";
  if (lang.startsWith("tr")) return "tr";
  return "kz";
}

const detectedPlace = detectPlace();

function localMethod(where: Place): PaymentMethod {
  if (where === "rf") return "rf_card";
  if (where === "tr") return "world_card";
  return "cis_card";
}

function localLabel(where: Place): string {
  if (where === "uz") return "Uzcard";
  if (where === "kg") return "Элкарт";
  if (where === "rf") return "Карта РФ";
  if (where === "tr") return "Международная карта";
  return "Kaspi";
}

function quietMethods(where: Place): { id: PaymentMethod; label: string }[] {
  const local = localMethod(where);
  return (
    [
      { id: "rf_card" as const, label: "Картой РФ" },
      { id: "world_card" as const, label: "Международной картой" },
      { id: "crypto" as const, label: "Криптовалютой" },
    ] satisfies { id: PaymentMethod; label: string }[]
  ).filter((item) => item.id !== local);
}

function payLabel(id: PaymentMethod, where: Place): string {
  if (id === "cis_card") return where === "uz" ? "Uzcard" : where === "kg" ? "Элкарт" : "Kaspi";
  if (id === "rf_card") return "Карта РФ";
  if (id === "world_card") return "Другая карта";
  return "Крипто";
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function formatCardNumber(value: string) {
  return digitsOnly(value)
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, "$1 ")
    .trim();
}

function formatExpiry(value: string) {
  const raw = digitsOnly(value).slice(0, 4);
  if (raw.length <= 2) return raw;
  return `${raw.slice(0, 2)}/${raw.slice(2)}`;
}

/** Демо-проверка карты: 16 цифр, MM/YY, CVC и имя. */
function cardFieldsReady(number: string, expiry: string, cvc: string, name: string) {
  return (
    digitsOnly(number).length === 16 &&
    digitsOnly(expiry).length === 4 &&
    digitsOnly(cvc).length >= 3 &&
    name.trim().length >= 2
  );
}

export default function App() {
  const [step, setStep] = useState<Step>("landing");
  const [quiz, setQuiz] = useState<Quiz>(emptyQuiz);
  const [user, setUser] = useState<User | null>(null);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", ""]);
  const [otpHint, setOtpHint] = useState("1111");
  const [otpChannel, setOtpChannel] = useState<OtpChannel>("whatsapp");
  const [otpNext, setOtpNext] = useState<OtpChannel | null>(null);
  /** Привязка телефона после входа через Google/Apple: код уже отправлен. */
  const [attachSent, setAttachSent] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [selected, setSelected] = useState<Psychologist | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [method, setMethod] = useState<PaymentMethod>(localMethod(detectedPlace));
  const place = detectedPlace;
  const [topup, setTopup] = useState(TOPUP_DEFAULT);
  const [authMode, setAuthMode] = useState<"phone" | "email" | "sso">("phone");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  /** После деактивации рабочей почты следующий успешный вход забирает историю. */
  const [mergeWork, setMergeWork] = useState(false);
  const [workLocked, setWorkLocked] = useState(false);
  const [payStage, setPayStage] = useState<"form" | "details" | "qr" | "bank" | "crypto">("form");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [cardName, setCardName] = useState("");
  const [cryptoNet, setCryptoNet] = useState<"USDT_TRC20" | "USDT_ERC20">("USDT_TRC20");
  const [cryptoTx, setCryptoTx] = useState("");
  const [cryptoFrom, setCryptoFrom] = useState("");
  const swipe = useRef<{
    x: number;
    y: number;
    fromControl: boolean;
    /** quiz2/quiz3: свайп листает шаг, даже если жест начался на чипе. */
    quizSwipe: boolean;
    captured: boolean;
    target: HTMLElement | null;
    scroller: HTMLElement | null;
    scrollLeft: number;
    axis: "x" | "y" | null;
    rowLocked: boolean;
  } | null>(null);
  /** Click сразу после свайпа или повторный click() не должен переключать чип. */
  const eatClick = useRef(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [paidBooking, setPaidBooking] = useState<Booking | null>(null);
  /** Последняя завершённая анкета; незаконченные правки в неё не попадают. */
  const [savedQuiz, setSavedQuiz] = useState<Quiz | null>(null);
  /** Пользователь ушёл в анкету или подборку из кабинета — показываем путь назад. */
  const [fromCabinet, setFromCabinet] = useState(false);
  /** Ближайшее свободное окно каждого психолога из подборки. */
  const [nearest, setNearest] = useState<Record<string, Slot | null>>({});
  /** Окно, которое клиент выбрал до психолога: сначала время, потом специалист. */
  const [wanted, setWanted] = useState<Slot | null>(null);
  /** Кто из подборки свободен в выбранное окно; null — ещё считаем. */
  const [freeIds, setFreeIds] = useState<Set<string> | null>(null);
  const [showBusy, setShowBusy] = useState(false);
  /** Раскрыт ли список свободных, которые не поместились в карусель. */
  const [showMore, setShowMore] = useState(false);
  /** Куда ведёт «Назад» с оплаты: к подборке на это время или к календарю психолога. */
  const [checkoutBack, setCheckoutBack] = useState<"slot" | "matches">("slot");
  /** Чью страницу открыли из подборки; после возврата карусель встаёт на эту карточку. */
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [slotError, setSlotError] = useState("");
  const [rescheduling, setRescheduling] = useState<Booking | null>(null);
  const [notice, setNotice] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [therapist, setTherapist] = useState<Psychologist | null>(null);
  /** Откуда пришли в каталог и к выбору времени — туда же ведёт «Назад». */
  const [catalogBack, setCatalogBack] = useState<"landing" | "matches" | "cabinet">("landing");
  const [catalogFavOnly, setCatalogFavOnly] = useState(false);
  const [slotBack, setSlotBack] = useState<"matches" | "catalog" | "cabinet">("matches");
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    api.favorites().then(setFavorites);
  }, []);

  /**
   * Подходящие по анкете: по ним строим общий календарь и список на выбранное время.
   * Сначала точные совпадения; если их меньше цели карусели — дополняем частичными
   * (очереди 2–3), не подменяя их «фальшивыми» точными.
   */
  const suitable = useMemo(() => {
    const ranked = matches.filter((m) => m.queue < 4);
    const exact = ranked.filter((m) => m.queue === 1);
    if (exact.length >= OFFER_TARGET) return exact;
    if (ranked.length > 0) return ranked;
    return matches;
  }, [matches]);

  const fitNow = useMemo(
    () => matchPsychologists(quiz).filter((psy) => psy.queue === 1).length,
    [quiz],
  );

  useEffect(() => {
    if (step !== "matches") return;
    let active = true;
    loadAvailability(matches).then((avail) => {
      if (!active) return;
      setNearest(
        Object.fromEntries(
          matches.map((psy) => [
            psy.id,
            nearestSlot(psy, avail[psy.id].taken, avail[psy.id].schedule),
          ]),
        ),
      );
      setFreeIds(
        wanted ? new Set(matches.filter((psy) => freeAt(psy, avail, wanted)).map((p) => p.id)) : null,
      );
    });
    return () => {
      active = false;
    };
  }, [step, matches, wanted, suitable]);


  const fromQuiz = matches.length > 0;
  const discount = bookings.length === 0 ? FIRST_SESSION_DISCOUNT : 0;

  /** Свободные в выбранное окно — по очередям подбора. */
  const grouped = useMemo(() => {
    const map = new Map<number, MatchResult[]>();
    for (const item of suitable) {
      if (!freeIds?.has(item.id)) continue;
      map.set(item.queue, [...(map.get(item.queue) ?? []), item]);
    }
    return [...map.entries()];
  }, [suitable, freeIds]);
  const busy = freeIds ? suitable.filter((m) => !freeIds.has(m.id)) : [];
  /**
   * Карусель на выбранное время: в центре лучшее совпадение, рядом остальные
   * точные, по краям те, кто подходит не целиком. more — точные сверх карусели.
   */
  const { shown: rail, more: moreFree } = useMemo(
    () => (freeIds ? offerFor(matches, freeIds) : { shown: [], more: [] }),
    [matches, freeIds],
  );
  const offered = rail.length + moreFree.length;
  const offeredExact = moreFree.length + rail.filter((item) => item.queue === 1).length;

  async function toggleFavorite(id: string) {
    setFavorites(await api.toggleFavorite(id));
  }

  async function finishQuiz() {
    if (quiz.topics.length === 0 || quiz.gender == null || quiz.age == null || quiz.budget == null) return;
    const list = await api.match(quiz);
    setMatches(list);
    setSavedQuiz(quiz);
    if (user) await api.saveQuiz(user.id, quiz);
    setWanted(null);
    setStep(user ? "time" : "auth");
  }

  /** После любого способа входа: с анкетой — к подборке, без неё — в кабинет. */
  async function enter(next: User) {
    setUser(next);
    setError("");
    setOtp(["", "", "", ""]);
    setBookings(await api.bookings(next.id));
    if (fromQuiz) {
      await api.saveQuiz(next.id, quiz);
    } else {
      const saved = await api.quiz(next.id);
      if (saved) {
        setQuiz(saved);
        setSavedQuiz(saved);
      }
    }
    if (mergeWork) {
      setMergeWork(false);
      setWorkLocked(false);
      setNotice("История рабочего аккаунта перенесена в этот вход.");
    }
    if (next.psychologistId && !(selected && slot)) {
      const psy =
        psychologists.find((item) => item.id === next.psychologistId) ??
        (await api.loginAsPsychologist());
      setTherapist(psy);
      setStep("therapist");
      return;
    }
    if (selected && slot) setStep("checkout");
    else setStep(fromQuiz ? (wanted ? "matches" : "time") : "cabinet");
  }

  async function submitEmail() {
    setError("");
    try {
      await enter(await api.loginWithEmail(email, password));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось войти");
    }
  }

  async function submitSso() {
    setError("");
    try {
      const result = await api.loginWithSso(workEmail);
      if (result.status === "deactivated") {
        setMergeWork(true);
        setWorkLocked(true);
        return;
      }
      await enter(result.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось войти");
    }
  }

  function openCabinet() {
    // Брошенные на полпути правки анкеты откатываем к сохранённым ответам.
    if (savedQuiz) setQuiz(savedQuiz);
    setFromCabinet(false);
    setStep("cabinet");
  }

  function pickPsychologist(psy: Psychologist, back: "matches" | "catalog" | "cabinet") {
    setSelected(psy);
    setSlot(null);
    setSlotError("");
    setSlotBack(back);
    setCheckoutBack("slot");
    setStep("slot");
  }

  /** Сразу к оплате окна, выбранного в общем календаре. */
  function bookWanted(psy: Psychologist) {
    if (!wanted) return;
    setSelected(psy);
    setSlot(wanted);
    setSlotBack("matches");
    setCheckoutBack("matches");
    setStep("checkout");
  }

  function digits(): string {
    return phone.replace(/\D/g, "");
  }

  async function sendCode(after: OtpChannel | null = null) {
    setError("");
    if (digits().length < 10) {
      setError("Введите номер телефона");
      return false;
    }
    const res = await api.requestCode(digits(), after);
    setOtpHint(res.hint);
    setOtpChannel(res.channel);
    setOtpNext(res.next);
    setOtp(["", "", "", ""]);
    return true;
  }

  async function verify() {
    setError("");
    try {
      await enter(await api.verify(digits(), otp.join("")));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка входа");
    }
  }

  async function attachPhone() {
    if (!user) return;
    setError("");
    try {
      setUser(await api.attachPhone(user.id, digits(), otp.join("")));
      setAttachSent(false);
      setOtp(["", "", "", ""]);
      setNotice("Телефон подтверждён. Код больше не понадобится.");
      openCabinet();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось подтвердить");
    }
  }

  async function loginWith(provider: ExternalProvider) {
    await enter(await api.loginWithProvider(provider));
  }

  const price = selected && slot ? slotPrice(selected.price, slot.startsAt) : 0;
  const hotDiscount = selected && slot ? selected.price - price : 0;
  const total = Math.max(price - discount, 0);
  const sessionPoints = Math.round(total / POINT_RUB);
  const bonusPts = bonusPoints(topup);
  const credited = Math.round(topup / POINT_RUB) + bonusPts;
  const covered = topup >= total;
  const cardReady = cardFieldsReady(cardNumber, cardExpiry, cardCvc, cardName);
  const cryptoReady = Boolean(cryptoNet);

  function backToPayForm() {
    setCardNumber("");
    setCardExpiry("");
    setCardCvc("");
    setCardName("");
    setCryptoTx("");
    setCryptoFrom("");
    setCryptoNet("USDT_TRC20");
    setPayStage("form");
  }

  async function pay() {
    if (!selected || !slot) return;
    if (!user) {
      setStep("auth");
      return;
    }
    setPaying(true);
    // Имитация ответа платёжной системы.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setPaying(false);
    let booking: Booking;
    try {
      booking = await api.checkout({
        userId: user.id,
        psychologistId: selected.id,
        psychologistName: selected.name,
        slotLabel: slot.label,
        startsAt: slot.startsAt,
        amount: topup,
        method,
      });
    } catch (e) {
      setSlotError(e instanceof Error ? e.message : "Не удалось оплатить");
      setStep("slot");
      return;
    }
    setBookings(await api.bookings(user.id));
    setPaidBooking(booking);
    backToPayForm();
    setStep("paid");
  }

  /** После первой покупки просим телефон, если вошли через Google, Apple или Telegram. */
  function afterPaid() {
    if (user && !user.phone && !user.ownerPsychologistId) {
      setPhone("");
      setAttachSent(false);
      setError("");
      setStep("addPhone");
    } else {
      openCabinet();
    }
  }

  async function cancelBooking(booking: Booking) {
    if (!user) return;
    const result = await api.cancelBooking(booking.id);
    setBookings(await api.bookings(user.id));
    setNotice(
      result.refund
        ? `Запись отменена. ${formatMoney(result.refund)} вернутся на карту в течение 3 дней.`
        : "Запись отменена без возврата: до начала было меньше 24 часов.",
    );
  }

  async function confirmReschedule(next: Slot) {
    if (!user || !rescheduling) return;
    try {
      await api.reschedule(rescheduling.id, next);
    } catch (e) {
      setSlotError(e instanceof Error ? e.message : "Не удалось перенести");
      return;
    }
    setBookings(await api.bookings(user.id));
    setRescheduling(null);
    setNotice(`Сессия перенесена на ${next.label}. Психолог получит уведомление.`);
    openCabinet();
  }

  async function enterTherapist() {
    setTherapist(await api.loginAsPsychologist());
    setStep("therapist");
  }

  /** Психолог открывает свой клиентский субаккаунт. */
  async function openClientAccount() {
    if (!therapist) return;
    const next = await api.clientAccountFor(therapist);
    setUser(next);
    setBookings(await api.bookings(next.id));
    setMatches([]);
    setSavedQuiz(await api.quiz(next.id));
    setNotice("Вы в клиентском аккаунте. Вернуться к работе — в «Профиле».");
    openCabinet();
  }

  function exitRoom() {
    const role = room?.role;
    setRoom(null);
    if (role === "psychologist") setStep("therapist");
    else openCabinet();
  }

  async function rate(rating: number) {
    if (room && user && room.role === "client") {
      await api.rateBooking(room.booking.id, rating);
      setBookings(await api.bookings(user.id));
      setNotice("Спасибо за оценку! Она помогает подбирать специалистов точнее.");
    }
    exitRoom();
  }

  function clearSession() {
    setUser(null);
    setQuiz(emptyQuiz);
    setMatches([]);
    setBookings([]);
    setSelected(null);
    setSlot(null);
    setPaidBooking(null);
    setSavedQuiz(null);
    setFromCabinet(false);
    setPhone("");
    setNotice("");
    setTherapist(null);
    setRoom(null);
    setRescheduling(null);
    setWanted(null);
    setProfile(null);
    setAuthMode("phone");
    setEmail("");
    setPassword("");
    setWorkEmail("");
    setMergeWork(false);
    setWorkLocked(false);
    setStep("landing");
  }

  async function logout() {
    await api.logout();
    clearSession();
  }

  function toggleTopic(topic: string) {
    const on = quiz.topics.includes(topic);
    let next: string[];
    if (topic === UNSURE) next = on ? [] : [UNSURE];
    else if (on) next = quiz.topics.filter((t) => t !== topic);
    else next = [...quiz.topics.filter((t) => t !== UNSURE), topic].slice(0, MAX_TOPICS);
    setQuiz({ ...quiz, topics: next });
  }

  const otpInputs = (
    <div className="otp">
      {otp.map((d, i) => (
        <input
          key={i}
          value={d}
          inputMode="numeric"
          maxLength={1}
          aria-label={`Цифра ${i + 1}`}
          onChange={(e) => {
            const next = [...otp];
            next[i] = e.target.value.replace(/\D/g, "").slice(-1);
            setOtp(next);
          }}
        />
      ))}
    </div>
  );

  const phoneInput = (
    <div className="phone-input">
      <span>+7</span>
      <input
        value={phone}
        inputMode="tel"
        aria-label="Номер телефона"
        onChange={(e) => setPhone(e.target.value)}
        placeholder="900 123 45 67"
      />
    </div>
  );

  function goNext() {
    if (step === "quiz2") {
      if (quiz.topics.length === 0) return;
      setStep("quiz3");
    } else if (step === "quiz3") {
      if (quiz.gender == null || quiz.age == null || quiz.budget == null) return;
      void finishQuiz();
    }
  }

  function goBack() {
    setError("");
    setPayStage("form");
    if (step === "quiz1") {
      if (fromCabinet) openCabinet();
      else setStep("landing");
    } else if (step === "quiz2") setStep("quiz1");
    else if (step === "quiz3") setStep("quiz2");
    else if (step === "auth") setStep(selected && slot ? "checkout" : fromQuiz ? "quiz3" : "landing");
    else if (step === "otp") setStep("auth");
    else if (step === "time") {
      if (fromCabinet) openCabinet();
      else setStep("quiz3");
    } else if (step === "matches") setStep("time");
    else if (step === "profile") setStep("matches");
    else if (step === "checkout") setStep(checkoutBack);
    else if (step === "slot") {
      if (slotBack === "cabinet") openCabinet();
      else setStep(slotBack);
    } else if (step === "catalog") {
      if (catalogBack === "cabinet") openCabinet();
      else setStep(catalogBack);
    } else if (step === "paid") openCabinet();
  }

  function swallowFollowingClick() {
    eatClick.current = true;
    window.setTimeout(() => {
      eatClick.current = false;
    }, 30);
  }

  return (
    <div className="app-shell">
      <div
        className={`phone ${["cabinet", "therapist", "video"].includes(step) ? "fit" : ""}`}
        onClickCapture={(event) => {
          if (!eatClick.current) return;
          eatClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={(event) => {
          const target = event.target as HTMLElement;
          // Карусель секций ЛК: горизонтальный жест не должен уходить в goBack.
          if (target.closest(".cab-sections, .cab-fav-strip")) return;
          const control = target.closest("button, input, textarea, a, select, label");
          const quizSwipe = step === "quiz2" || step === "quiz3";
          const scroller = quizSwipe
            ? (target.closest(".chips.nudge, .option-row") as HTMLElement | null)
            : null;
          const gesture = {
            x: event.clientX,
            y: event.clientY,
            fromControl: !!control,
            quizSwipe,
            captured: false,
            target: (control as HTMLElement | null) ?? null,
            scroller,
            scrollLeft: scroller?.scrollLeft ?? 0,
            axis: null as "x" | "y" | null,
            rowLocked: false,
          };
          swipe.current = gesture;
          // На остальных экранах жест с кнопки или поля не ведём: тап остаётся тапом.
          if (!quizSwipe && gesture.fromControl) return;
          const node = event.currentTarget;
          try {
            node.setPointerCapture(event.pointerId);
            gesture.captured = node.hasPointerCapture(event.pointerId);
          } catch {
            gesture.captured = false;
          }
        }}
        onPointerMove={(event) => {
          const start = swipe.current;
          if (!start?.scroller) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!start.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
            start.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
          }
          if (start.axis !== "x") return;
          // Явный свайп экрана забирает жест у горизонтальной ленты чипов.
          if (Math.abs(dx) >= 72 && Math.abs(dy) < 48) {
            start.rowLocked = true;
            start.scroller.scrollLeft = start.scrollLeft;
            return;
          }
          if (!start.rowLocked && Math.abs(dx) >= 12) {
            start.scroller.scrollLeft = start.scrollLeft - dx;
          }
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          const node = event.currentTarget;
          if (node.hasPointerCapture(event.pointerId)) {
            try {
              node.releasePointerCapture(event.pointerId);
            } catch {
              /* указатель уже отпущен */
            }
          }
          if (!start || (start.fromControl && !start.quizSwipe)) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          const swiped = Math.abs(dy) < 48 && Math.abs(dx) >= 72;
          if (!swiped) {
            // Короткий тап по чипу: захват указателя иначе съедает click.
            const tap = Math.abs(dx) < 12 && Math.abs(dy) < 12;
            if (tap && start.captured && start.quizSwipe && start.target) {
              start.target.click();
              swallowFollowingClick();
            }
            return;
          }
          if (start.scroller) start.scroller.scrollLeft = start.scrollLeft;
          if (start.fromControl) swallowFollowingClick();
          // На шагах анкеты вправо — дальше, влево — назад.
          // На остальных экранах вправо по-прежнему возвращает.
          if (start.quizSwipe) {
            if (dx > 0) goNext();
            else goBack();
          } else if (dx > 0) goBack();
        }}
        onPointerCancel={() => {
          const start = swipe.current;
          swipe.current = null;
          if (start?.rowLocked && start.scroller) {
            start.scroller.scrollLeft = start.scrollLeft;
          }
        }}
      >
        {step === "landing" && (
          <div className="screen landing">
            <header className="home-bar">
              <img className="brand-logo" src={logo} alt="sezim" />
              <span className="home-tools" aria-hidden="true">
                <span className="home-device">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="4.2" y="1.6" width="7.6" height="12.8" rx="3.4" stroke="white" strokeWidth="1.6" />
                  </svg>
                </span>
                <span className="home-menu">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </header>
            <div className="home-center">
              <h1>
                Найдите своего
                <br />
                психолога
              </h1>
              <img className="home-hero" src={chair} alt="" />
              <p className="home-caption">Индивидуальные онлайн-сессии</p>
            </div>
            <div className="home-bottom">
              <button className="btn" onClick={() => setStep("quiz1")}>
                подобрать психолога →
              </button>
              <nav className="home-links">
              <button
                className="link-btn"
                onClick={() => {
                  setCatalogBack("landing");
                  setCatalogFavOnly(false);
                  setStep("catalog");
                }}
              >
                Все специалисты
              </button>
              <button className="link-btn" onClick={() => setStep("auth")}>
                Войти
              </button>
            </nav>
            </div>
          </div>
        )}

        {step === "catalog" && (
          <Catalog
            key={`${catalogBack}-${catalogFavOnly}`}
            quiz={savedQuiz}
            favorites={favorites}
            onFavorite={toggleFavorite}
            onlyFavorites={catalogFavOnly}
            backLabel={
              catalogBack === "matches"
                ? "К подборке"
                : catalogBack === "cabinet"
                  ? "В личный кабинет"
                  : "На главную"
            }
            onBack={() => (catalogBack === "cabinet" ? openCabinet() : setStep(catalogBack))}
            onPick={(psy) => pickPsychologist(psy, "catalog")}
          />
        )}

        {step === "quiz1" && (
          <div className="screen">
            <Progress n={1} />
            <h2>Для кого ищем специалиста?</h2>
            {(
              [
                ["individual", "Только для меня", "Индивидуальная терапия"],
                ["couple", "Для пары", "Парная / семейная терапия"],
                ["teen", "Для ребенка", "Детский и подростковый формат"],
              ] as [Format, string, string][]
            ).map(([id, title, desc]) => (
              <button
                key={id}
                className={`choice ${quiz.format === id ? "on" : ""}`}
                onClick={() => {
                  setQuiz({ ...quiz, format: id });
                  setStep("quiz2");
                }}
              >
                <strong>{title}</strong>
                <div className="hint">{desc}</div>
              </button>
            ))}
          </div>
        )}

        {step === "quiz2" && (
          <div className="screen swipeable">
            <div className="screen-scroll">
            <Progress n={2} />
            <h2>Что вас беспокоит?</h2>
            <p className="fit-count">
              Под ваш запрос подходят {fitNow}{" "}
              {plural(fitNow, ["психолог", "психолога", "психологов"])}
            </p>

            {TOPIC_GROUPS.map((group) => (
              <div key={group.title} className="topic-group">
                <div className="queue-title">{group.title}</div>
                <div className="chips nudge">
                  {group.topics.map((topic) => (
                    <button
                      key={topic}
                      className={`chip ${quiz.topics.includes(topic) ? "on" : ""}`}
                      aria-pressed={quiz.topics.includes(topic)}
                      onClick={() => toggleTopic(topic)}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="chips">
              <button
                className={`chip ${quiz.topics.includes(UNSURE) ? "on" : ""}`}
                aria-pressed={quiz.topics.includes(UNSURE)}
                onClick={() => toggleTopic(UNSURE)}
              >
                {UNSURE}
              </button>
            </div>
            </div>
            <div className="dock">
              <button
                className="btn progress"
                style={{ ["--fill" as string]: `${Math.round((quiz.topics.length / MAX_TOPICS) * 100)}%` }}
                disabled={quiz.topics.length === 0}
                onClick={() => setStep("quiz3")}
              >
                <span className="btn-label">далее</span>
              </button>
            </div>
          </div>
        )}
        {step === "quiz3" && (
          <div className="screen swipeable">
            <div className="screen-scroll">
            <Progress n={3} />
            <h2>Давайте немного уточним</h2>
            <p className="fit-count">
              Под ваш запрос подходят {fitNow}{" "}
              {plural(fitNow, ["психолог", "психолога", "психологов"])}
            </p>
            <div className="ask-card">
              <strong>Какого пола должен быть психолог?</strong>
              <OptionRow
                options={
                  (["male", "female", "any"] as const).map(
                    (id) => GENDER_OPTIONS.find(([value]) => value === id)!,
                  )
                }
                value={quiz.gender}
                onChange={(gender) => setQuiz({ ...quiz, gender })}
              />
            </div>
            <div className="ask-card">
              <strong>Возраст специалиста</strong>
              <OptionRow
                options={AGE_OPTIONS}
                value={quiz.age}
                onChange={(age) => setQuiz({ ...quiz, age })}
              />
            </div>
            <div className="ask-card">
              <strong>Какая стоимость сессии вам комфортна?</strong>
              <OptionRow
                options={BUDGET_OPTIONS}
                value={quiz.budget}
                onChange={(budget) => setQuiz({ ...quiz, budget })}
              />
            </div>
            </div>
            <div className="dock">
              <button
                className="btn progress"
                style={{
                  ["--fill" as string]: `${Math.round(([quiz.gender, quiz.age, quiz.budget].filter((value) => value != null).length / 3) * 100)}%`,
                }}
                disabled={quiz.gender == null || quiz.age == null || quiz.budget == null}
                onClick={() => void finishQuiz()}
              >
                <span className="btn-label">далее</span>
              </button>
            </div>
            <SwipeHint />
          </div>
        )}

        {step === "auth" && (
          <div className="screen overlay-host" style={{ overflowY: "auto" }}>
            <h2>
              {selected && slot
                ? "Войдите, чтобы оплатить"
                : fromQuiz
                  ? "Мы подобрали самых подходящих вам психологов"
                  : "Вход в личный кабинет"}
            </h2>
            <p>
              {fromQuiz
                ? "Авторизуйтесь, чтобы открыть и сохранить подборку."
                : "Один вход для клиента и психолога. Роль определится сама."}
            </p>
            <div className="auth-tabs">
              <button
                type="button"
                className={authMode === "phone" ? "on" : ""}
                onClick={() => {
                  setError("");
                  setAuthMode("phone");
                }}
              >
                Телефон
              </button>
              <button
                type="button"
                className={authMode === "email" ? "on" : ""}
                onClick={() => {
                  setError("");
                  setAuthMode("email");
                }}
              >
                Почта
              </button>
            </div>
            {authMode === "phone" && (
              <>
                {phoneInput}
                {error && <p className="error">{error}</p>}
                {fromQuiz && <p className="hint">Демовход. Код не отправляется.</p>}
                <button
                  className="btn"
                  onClick={async () => {
                    if (await sendCode()) setStep("otp");
                  }}
                >
                  получить код
                </button>
                <p className="hint" style={{ marginTop: 10 }}>
                  Код пришлём в WhatsApp или Telegram, если их нет — по SMS. Номер проверяем один
                  раз, дальше вход без кода.
                </p>
              </>
            )}
            {authMode === "email" && (
              <>
                <input
                  className="auth-field"
                  type="email"
                  value={email}
                  aria-label="Почта"
                  placeholder="name@example.com"
                  onChange={(event) => setEmail(event.target.value)}
                />
                <input
                  className="auth-field"
                  type="password"
                  value={password}
                  aria-label="Пароль"
                  placeholder="Пароль"
                  onChange={(event) => setPassword(event.target.value)}
                />
                {error && <p className="error">{error}</p>}
                <button className="btn" onClick={() => void submitEmail()}>
                  Войти
                </button>
                <p className="hint">
                  Демо кабинета психолога: {DEMO_PSYCHOLOGIST_EMAIL}, пароль любой.
                </p>
              </>
            )}
            {authMode === "sso" && (
              <>
                <input
                  className="auth-field"
                  type="email"
                  value={workEmail}
                  aria-label="Рабочая почта"
                  placeholder="name@company.com"
                  onChange={(event) => setWorkEmail(event.target.value)}
                />
                {error && <p className="error">{error}</p>}
                <button className="btn" onClick={() => void submitSso()}>
                  Войти по рабочей почте
                </button>
                <p className="hint">Демо деактивации: {DEMO_DEACTIVATED_EMAIL}</p>
              </>
            )}
            <div className="divider">или</div>
            <div className="provider-row">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="provider-circle"
                  aria-label={`Войти через ${p.label}`}
                  onClick={() => loginWith(p.id)}
                >
                  <ProviderMark provider={p.id} />
                </button>
              ))}
            </div>
            <p className="hint" style={{ marginTop: 16 }}>
              В прототипе Google, Apple и Telegram срабатывают сразу. Телефон попросим после
              первой оплаты — чтобы можно было восстановить доступ.
            </p>
            {workLocked && (
              <div className="sheet-back">
                <div className="sheet" role="dialog" aria-labelledby="work-locked-title">
                  <h2 id="work-locked-title">Рабочий аккаунт деактивирован</h2>
                  <p>
                    Доступ по рабочей почте закрыт. Сессии, переписку и баланс сохраним. Войдите
                    другим способом — аккаунты соединятся.
                  </p>
                  <div className="provider-row">
                    {PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="provider-circle"
                        aria-label={`Войти через ${p.label}`}
                        onClick={() => loginWith(p.id)}
                      >
                        <ProviderMark provider={p.id} />
                      </button>
                    ))}
                  </div>
                  <div className="sheet-actions">
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        setWorkLocked(false);
                        setAuthMode("phone");
                      }}
                    >
                      Войти по телефону
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        setWorkLocked(false);
                        setAuthMode("email");
                      }}
                    >
                      Войти по почте
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {step === "otp" && (
          <div className="screen">
            <h2>Введите код</h2>
            <p>
              Отправили код в <strong>{OTP_CHANNELS[otpChannel]}</strong> на +7 {phone}. В
              прототипе код всегда {otpHint}.
            </p>
            {otpInputs}
            {error && <p className="error">{error}</p>}
            <button className="btn" onClick={verify}>
              Войти
            </button>
            {otpNext && (
              <button
                className="link-btn"
                style={{ marginTop: 14 }}
                onClick={() => sendCode(otpChannel)}
              >
                Не пришёл? Отправить {otpNext === "sms" ? "по SMS" : `в ${OTP_CHANNELS[otpNext]}`}
              </button>
            )}
          </div>
        )}

        {step === "addPhone" && user && (
          <div className="screen">
            <span className="eyebrow">Последний шаг</span>
            <h2>Оставьте номер телефона</h2>
            <p>
              По нему восстановим доступ, если потеряете вход через{" "}
              {PROVIDERS.find((p) => p.id === user.provider)?.label ?? "сервис"}, и напомним о
              сессии. Подтвердим один раз.
            </p>
            {phoneInput}
            {attachSent && (
              <>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Код отправлен в {OTP_CHANNELS[otpChannel]}. В прототипе — {otpHint}.
                </p>
                {otpInputs}
              </>
            )}
            {error && <p className="error">{error}</p>}
            {attachSent ? (
              <button className="btn" onClick={attachPhone}>
                Подтвердить
              </button>
            ) : (
              <button
                className="btn"
                onClick={async () => {
                  if (await sendCode()) setAttachSent(true);
                }}
              >
                Получить код
              </button>
            )}
            <button className="btn ghost mt-auto" onClick={openCabinet}>
              Позже
            </button>
          </div>
        )}

        {step === "time" && (
          <TimeFirst
            list={suitable}
            initial={wanted}
            backLabel={fromCabinet ? "В личный кабинет" : "К анкете"}
            onBack={fromCabinet ? openCabinet : () => setStep("quiz3")}
            onPick={(next) => {
              setWanted(next);
              setFreeIds(null);
              setShowBusy(false);
              setShowMore(false);
              setStep("matches");
            }}
          />
        )}

        {step === "matches" && wanted && (
          <div className="screen" style={{ overflowY: "auto" }}>
            <Brand step={2} />
            <h2>Выберите психолога</h2>
            <p className="fit-count">
              {freeIds === null
                ? "Проверяем расписание…"
                : `Свободны в выбранное время: ${offered}${
                    offeredExact === offered
                      ? ""
                      : offeredExact > 0
                        ? `, из них полностью ${plural(offeredExact, ["подходит", "подходят", "подходят"])} ${offeredExact}`
                        : ", подходят частично"
                  }`}
            </p>

            {freeIds !== null && grouped.length === 0 && rail.length === 0 && (
              <p>В это время никто из подборки не свободен. Свайпните вправо и выберите другое окно.</p>
            )}
            <MatchRail
              list={rail}
              highlight={quiz.topics}
              startsAt={wanted.startsAt}
              startId={profile?.startsAt === wanted.startsAt ? profile.psy.id : undefined}
              favorites={favorites}
              onFavorite={toggleFavorite}
              onPick={bookWanted}
              onProfile={(view) => {
                setProfile({ ...view, startsAt: wanted.startsAt });
                setStep("profile");
              }}
            />

            {moreFree.length > 0 && !showMore && (
              <button className="link-btn" style={{ marginTop: 6 }} onClick={() => setShowMore(true)}>
                Ещё {moreFree.length}{" "}
                {plural(moreFree.length, [
                  "подходит по анкете и свободен",
                  "подходят по анкете и свободны",
                  "подходят по анкете и свободны",
                ])}{" "}
                в это время — показать
              </button>
            )}
            {moreFree.length > 0 && showMore && (
              <>
                <div className="queue-title">Тоже подходят и свободны в это время</div>
                {moreFree.map((psy) => (
                  <PsyCard
                    key={psy.id}
                    psy={psy}
                    highlight={quiz.topics}
                    note={psy.gender === "female" ? "Свободна в выбранное время" : "Свободен в выбранное время"}
                    priceNow={slotPrice(psy.price, wanted.startsAt)}
                    favorite={favorites.includes(psy.id)}
                    onFavorite={() => toggleFavorite(psy.id)}
                    actionLabel="Выбрать психолога →"
                    onPick={() => bookWanted(psy)}
                  />
                ))}
              </>
            )}

            {busy.length > 0 && !showBusy && (
              <button className="link-btn" style={{ marginTop: 6 }} onClick={() => setShowBusy(true)}>
                Ещё {busy.length} подходят по анкете, но заняты в это время — показать
              </button>
            )}
            {busy.length > 0 && showBusy && (
              <>
                <div className="queue-title">Подходят, но заняты в это время</div>
                {busy.map((psy) => (
                  <PsyCard
                    key={psy.id}
                    psy={psy}
                    highlight={quiz.topics}
                    nearest={psy.id in nearest ? nearest[psy.id] : undefined}
                    favorite={favorites.includes(psy.id)}
                    onFavorite={() => toggleFavorite(psy.id)}
                    onPick={() => pickPsychologist(psy, "matches")}
                  />
                ))}
              </>
            )}

            <button
              className="see-all"
              onClick={() => {
                setCatalogBack("matches");
                setCatalogFavOnly(false);
                setStep("catalog");
              }}
            >
              <strong>Посмотреть всех специалистов</strong>
              <span className="hint">
                Каталог с фильтрами по языку, цене и методу, избранное и сравнение →
              </span>
            </button>
          </div>
        )}

        {step === "profile" && profile && wanted && (
          <PsychologistPage
            psy={profile.psy}
            highlight={quiz.topics}
            priceNow={profile.priceNow}
            slotLabel={wanted.label}
            reason={profile.reason}
            favorite={favorites.includes(profile.psy.id)}
            onFavorite={() => toggleFavorite(profile.psy.id)}
            brandStep={2}
            actionLabel="Выбрать психолога →"
            onPick={() => bookWanted(profile.psy)}
          />
        )}

        {step === "slot" && selected && (
          <SlotPicker
            psy={selected}
            title="Выберите дату и время"
            actionLabel="Перейти к оплате"
            error={slotError}
            onBack={() => (slotBack === "cabinet" ? openCabinet() : setStep(slotBack))}
            onPick={(next) => {
              setSlot(next);
              setSlotError("");
              setStep("checkout");
            }}
          />
        )}

        {step === "reschedule" && rescheduling && (
          <SlotPicker
            psy={psychologists.find((p) => p.id === rescheduling.psychologistId)!}
            title="Перенос сессии"
            actionLabel="Перенести сюда"
            showPrice={false}
            current={rescheduling.startsAt}
            error={slotError}
            onBack={() => {
              setRescheduling(null);
              openCabinet();
            }}
            onPick={confirmReschedule}
          />
        )}

        {step === "video" && room && (
          <VideoRoom
            booking={room.booking}
            psy={psychologists.find((p) => p.id === room.booking.psychologistId)}
            role={room.role}
            peerName={room.peerName}
            onExit={exitRoom}
            onRate={rate}
          />
        )}

        {step === "therapist" && therapist && (
          <PsychologistCabinet
            psy={therapist}
            onLogout={logout}
            onClientAccount={openClientAccount}
            onEnterRoom={(booking, peerName) => {
              setRoom({ booking, role: "psychologist", peerName });
              setStep("video");
            }}
          />
        )}

        {step === "checkout" && selected && slot && (
          <div className="screen" style={{ overflowY: "auto" }}>
            <Brand step={3} />
            {payStage === "form" ? (
              <>
                <h2>Пополнение баланса</h2>
                <div className="pay-person">
                  <Avatar name={selected.name} src={selected.photo} />
                  <div>
                    <strong>{selected.name}</strong>
                    <div className="hint">{selected.method}</div>
                  </div>
                </div>
                <div className="pay-lines">
                  <strong>{slot.label}</strong>
                  <span className="hint">Сессия спишется с баланса</span>
                </div>
                <div className="queue-title">Сколько положить на счёт</div>
                <p className="hint">
                  Шкала от 0 ₽. Сессия стоит {sessionPoints.toLocaleString("ru-RU")} баллов. Справа
                  начисляется бонус.
                </p>
                <input
                  className="topup"
                  type="range"
                  min={0}
                  max={TOPUP_MAX}
                  step={100}
                  value={Math.min(topup, TOPUP_MAX)}
                  aria-label="Сумма пополнения"
                  style={{ ["--fill" as string]: `${(Math.min(topup, TOPUP_MAX) / TOPUP_MAX) * 100}%` }}
                  onChange={(event) => setTopup(Number(event.target.value))}
                />
                <div className="topup-scale">
                  <span>0 ₽</span>
                  <span>{formatMoney(TOPUP_MAX)}</span>
                </div>
                <div className="pay-total">
                  <strong>К оплате</strong>
                  <strong>{formatMoney(topup)}</strong>
                </div>
                <div className="pay-local">
                  <button
                    type="button"
                    className={`pay-pill ${method === localMethod(place) ? "on" : ""}`}
                    aria-pressed={method === localMethod(place)}
                    onClick={() => setMethod(localMethod(place))}
                  >
                    {localLabel(place)}
                  </button>
                </div>
                <div className="pay-quiet">
                  {quietMethods(place).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`minor ${method === item.id ? "on" : ""}`}
                      aria-pressed={method === item.id}
                      onClick={() => setMethod(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="hint" style={{ marginTop: 8 }}>
                  {PAYMENT_OPTIONS.find((option) => option.id === method)?.hint}. Отмена и перенос
                  бесплатно, если до сессии больше 24 часов.
                </p>
                <div className="pay-sticky">
                  <aside className="info-window" aria-label="Баллы и бонусы">
                    <div className="info-title">
                      <span className="info-mark" aria-hidden="true">
                        i
                      </span>
                      <strong>Курс: 1 балл = {POINT_RUB} ₽</strong>
                    </div>
                    <p>Платите в рублях. На баланс зачисляются баллы — ими оплачиваются сессии.</p>
                    <p>
                      Зачислим <strong>{credited.toLocaleString("ru-RU")} баллов</strong>
                      {bonusPts > 0 && (
                        <>
                          {" "}
                          <span className="bonus-pill">бонус +{bonusPts.toLocaleString("ru-RU")}</span>
                        </>
                      )}
                    </p>
                    {!covered && (
                      <p>Для записи нужно минимум {sessionPoints.toLocaleString("ru-RU")} баллов.</p>
                    )}
                    {discount > 0 && <p>Первая сессия дешевле на {formatMoney(discount)}.</p>}
                    {hotDiscount > 0 && slot && <p>{discountReason(slot.startsAt)}</p>}
                  </aside>
                  <button
                    className="btn"
                    disabled={!covered}
                    onClick={() => {
                      if (!covered) return;
                      if (!user) {
                        setStep("auth");
                        return;
                      }
                      // Kaspi / локальный СНГ — сразу QR; карты и крипта — сначала данные.
                      setPayStage(method === "cis_card" ? "qr" : "details");
                    }}
                  >
                    {!covered
                      ? `Нужно минимум ${formatMoney(total)}`
                      : user
                        ? "Пополнить и записаться"
                        : "Войти и оплатить"}
                  </button>
                </div>
              </>
            ) : payStage === "details" ? (
              <>
                <h2>
                  {method === "crypto"
                    ? "Данные перевода"
                    : `Карта · ${payLabel(method, place)}`}
                </h2>
                <p className="hint">Демо: деньги не списываются, подойдут любые похожие на правду данные.</p>
                {method === "crypto" ? (
                  <div className="pay-details">
                    <div className="queue-title">Сеть и валюта</div>
                    <div className="pay-net">
                      <button
                        type="button"
                        className={`chip ${cryptoNet === "USDT_TRC20" ? "on" : ""}`}
                        aria-pressed={cryptoNet === "USDT_TRC20"}
                        onClick={() => setCryptoNet("USDT_TRC20")}
                      >
                        USDT · TRC20
                      </button>
                      <button
                        type="button"
                        className={`chip ${cryptoNet === "USDT_ERC20" ? "on" : ""}`}
                        aria-pressed={cryptoNet === "USDT_ERC20"}
                        onClick={() => setCryptoNet("USDT_ERC20")}
                      >
                        USDT · ERC20
                      </button>
                    </div>
                    <label className="field">
                      Хэш транзакции
                      <input
                        className="auth-field"
                        value={cryptoTx}
                        placeholder="необязательно"
                        autoComplete="off"
                        onChange={(event) => setCryptoTx(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      Адрес, с которого отправите
                      <input
                        className="auth-field"
                        value={cryptoFrom}
                        placeholder="необязательно"
                        autoComplete="off"
                        onChange={(event) => setCryptoFrom(event.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="pay-details">
                    <label className="field">
                      Номер карты
                      <input
                        className="auth-field"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        value={cardNumber}
                        placeholder="ACCT-000003"
                        onChange={(event) => setCardNumber(formatCardNumber(event.target.value))}
                      />
                    </label>
                    <div className="pay-card-row">
                      <label className="field">
                        Срок MM/YY
                        <input
                          className="auth-field"
                          inputMode="numeric"
                          autoComplete="cc-exp"
                          value={cardExpiry}
                          placeholder="12/28"
                          onChange={(event) => setCardExpiry(formatExpiry(event.target.value))}
                        />
                      </label>
                      <label className="field">
                        CVC
                        <input
                          className="auth-field"
                          inputMode="numeric"
                          autoComplete="cc-csc"
                          value={cardCvc}
                          placeholder="123"
                          maxLength={4}
                          onChange={(event) => setCardCvc(digitsOnly(event.target.value).slice(0, 4))}
                        />
                      </label>
                    </div>
                    <label className="field">
                      Имя на карте
                      <input
                        className="auth-field"
                        autoComplete="cc-name"
                        value={cardName}
                        placeholder="IVAN IVANOV"
                        onChange={(event) => setCardName(event.target.value.toUpperCase())}
                      />
                    </label>
                  </div>
                )}
                <button
                  className="btn"
                  disabled={method === "crypto" ? !cryptoReady : !cardReady}
                  onClick={() => setPayStage(method === "crypto" ? "crypto" : "bank")}
                >
                  Продолжить
                </button>
                <button className="btn secondary" style={{ marginTop: 10 }} onClick={backToPayForm}>
                  Другой способ
                </button>
              </>
            ) : (
              <>
                <h2>
                  {payStage === "qr"
                    ? `Оплата через ${payLabel("cis_card", place)}`
                    : payStage === "crypto"
                      ? "Перевод криптовалюты"
                      : "Банк подтверждает карту"}
                </h2>
                {payStage === "qr" && (
                  <>
                    <p>Отсканируйте код в приложении банка и подтвердите {formatMoney(topup)}.</p>
                    <div className="qr" aria-hidden="true" />
                  </>
                )}
                {payStage === "crypto" && (
                  <p>
                    Переведите {formatMoney(topup)} в{" "}
                    {cryptoNet === "USDT_ERC20" ? "USDT, сеть ERC20" : "USDT, сеть TRC20"}, на адрес
                    TSezimDemo1111. После сети нажмите «Я отправил».
                  </p>
                )}
                {payStage === "bank" && (
                  <p>Банк проверяет карту. В прототипе платёж подтверждается на следующем шаге, деньги не списываются.</p>
                )}
                <button className="btn" onClick={pay} disabled={paying}>
                  {paying
                    ? "Ждём подтверждения…"
                    : payStage === "qr"
                      ? "Я оплатил"
                      : payStage === "crypto"
                        ? "Я отправил"
                        : "Подтвердить"}
                </button>
                <button className="btn secondary" style={{ marginTop: 10 }} onClick={backToPayForm}>
                  Другой способ
                </button>
              </>
            )}
          </div>
        )}

        {step === "paid" && paidBooking && (
          <div className="screen">
            <h2>Сессия оплачена</h2>
            <p>Запись добавлена в личный кабинет.</p>
            <BookingCard booking={paidBooking} />
            <button className="btn mt-auto" onClick={afterPaid}>
              Перейти в личный кабинет
            </button>
          </div>
        )}

        {step === "cabinet" && user && (
          <Cabinet
            user={user}
            bookings={bookings}
            quiz={savedQuiz}
            favorites={favorites}
            onBookWith={(psy) => pickPsychologist(psy, "cabinet")}
            onFindPsychologist={() => {
              setFromCabinet(true);
              setStep(fromQuiz ? "time" : "quiz1");
            }}
            onOpenFavorites={() => {
              setCatalogBack("cabinet");
              setCatalogFavOnly(true);
              setStep("catalog");
            }}
            onAddPhone={() => {
              setPhone("");
              setAttachSent(false);
              setError("");
              setStep("addPhone");
            }}
            onSwitchToTherapist={() => {
              setNotice("");
              if (therapist) setStep("therapist");
              else enterTherapist();
            }}
            onEditQuiz={() => {
              setFromCabinet(true);
              setStep("quiz1");
            }}
            onUserChange={setUser}
            onLogout={logout}
            notice={notice}
            onDismissNotice={() => setNotice("")}
            onCancel={cancelBooking}
            onReschedule={(booking) => {
              setRescheduling(booking);
              setSlotError("");
              setStep("reschedule");
            }}
            onEnterRoom={(booking) => {
              setRoom({ booking, role: "client", peerName: booking.psychologistName });
              setStep("video");
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Лучшее совпадение в центре, соседи выглядывают слева и справа. */
function centerBest<T>(list: T[]): T[] {
  if (list.length < 2) return list;
  const [best, ...rest] = list;
  const right = rest.filter((_, index) => index % 2 === 0);
  const left = rest.filter((_, index) => index % 2 === 1);
  if (left.length === 0 && right.length > 0) {
    const [first, ...tail] = right;
    return [first, best, ...tail];
  }
  return [...left.reverse(), best, ...right];
}

function MatchRail({
  list,
  highlight,
  startsAt,
  favorites,
  onFavorite,
  onPick,
  onProfile,
  startId,
}: {
  list: MatchResult[];
  highlight: string[];
  startsAt: string;
  favorites: string[];
  onFavorite: (id: string) => void;
  onPick: (psy: MatchResult) => void;
  /** Открыть страницу психолога с той же ценой и пояснением, что на карточке. */
  onProfile: (view: { psy: MatchResult; priceNow: number; reason?: string }) => void;
  /** Карточка, на которой открыть карусель; по умолчанию — лучшее совпадение. */
  startId?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const key = list.map((psy) => `${psy.id}:${psy.queue}`).join("|");
  const slides = centerBest(list);
  const bestId = list[0]?.id ?? "";
  const firstId = startId && list.some((psy) => psy.id === startId) ? startId : bestId;
  const [focusId, setFocusId] = useState(firstId);

  useEffect(() => {
    const root = scroller.current;
    if (!root || !firstId) return;
    const align = () => {
      const first = root.querySelector<HTMLElement>(`[data-id="${firstId}"]`);
      if (!first) return;
      root.scrollLeft = Math.max(0, first.offsetLeft - (root.clientWidth - first.clientWidth) / 2);
      setFocusId(firstId);
    };
    align();
    const frame = requestAnimationFrame(align);
    return () => cancelAnimationFrame(frame);
  }, [key, firstId]);

  function onScroll() {
    const root = scroller.current;
    if (!root) return;
    const mid = root.scrollLeft + root.clientWidth / 2;
    let next = "";
    let dist = Infinity;
    root.querySelectorAll<HTMLElement>("[data-id]").forEach((node) => {
      const delta = Math.abs(node.offsetLeft + node.clientWidth / 2 - mid);
      if (delta < dist) {
        dist = delta;
        next = node.dataset.id ?? "";
      }
    });
    if (next) setFocusId((prev) => (prev === next ? prev : next));
  }

  if (slides.length === 0) return null;

  return (
    <div className="carousel" ref={scroller} onScroll={onScroll}>
      {slides.map((psy) => {
        const priceNow = slotPrice(psy.price, startsAt);
        const reason = psy.queue > 1 ? `Может подойти: ${psy.reason}` : undefined;
        return (
          <div className="carousel-item" key={psy.id} data-id={psy.id}>
            <PsyCard
              psy={psy}
              layout="slide"
              focused={psy.id === focusId}
              highlight={highlight}
              priceNow={priceNow}
              favorite={favorites.includes(psy.id)}
              onFavorite={() => onFavorite(psy.id)}
              reason={reason}
              actionLabel="Выбрать психолога →"
              onPick={() => onPick(psy)}
              onProfile={() => onProfile({ psy, priceNow, reason })}
            />
          </div>
        );
      })}
    </div>
  );
}

function SwipeHint() {
  return (
    <p className="swipe-hint" aria-hidden="true">
      свайпните вправо
    </p>
  );
}

function Progress({ n }: { n: number }) {
  return (
    <div className="progress">
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? "on" : ""} />
      ))}
    </div>
  );
}

/** Ряд вариантов ответа, которые листаются по горизонтали. */
function OptionRow<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: [T, string][];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div className="option-row" role="radiogroup">
      {options.map(([id, label]) => (
        <button
          key={String(id)}
          role="radio"
          aria-checked={value === id}
          className={`choice ${value === id ? "on" : ""}`}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
