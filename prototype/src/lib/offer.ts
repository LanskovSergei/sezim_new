import type { MatchResult } from "../types";

/** Сколько карточек показываем в карусели на выбранное время. */
export const OFFER_TARGET = 7;

/**
 * Кого предлагаем на выбранное окно.
 * shown — карусель: сначала те, у кого совпало всё (очередь 1), затем те, кто
 * подходит не целиком (очереди 2 и 3), пока не наберётся OFFER_TARGET.
 * more — остальные свободные из очереди 1, если их больше, чем помещается.
 * Очередь 4 не предлагаем. Порядок внутри очередей — как в подборе.
 */
export function offerFor(
  matches: MatchResult[],
  freeIds: Set<string>,
): { shown: MatchResult[]; more: MatchResult[] } {
  const free = matches.filter((item) => freeIds.has(item.id) && item.queue < 4);
  return {
    shown: free.slice(0, OFFER_TARGET),
    more: free.slice(OFFER_TARGET).filter((item) => item.queue === 1),
  };
}
