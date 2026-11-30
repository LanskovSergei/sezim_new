import { useState } from "react";

type Props = {
  name: string;
  /** Фото; если его нет или оно не загрузилось — показываем инициалы. */
  src?: string;
  size?: "small" | "normal";
};

const TONES = ["#f6e7a8", "#f3d6c4", "#d9e4f2", "#e7f0dc", "#f7e3ea", "#eee6d6"];

function tone(name: string): string {
  let sum = 0;
  for (const ch of name) sum += ch.charCodeAt(0);
  return TONES[sum % TONES.length];
}

/** Аватар психолога или клиента с запасным вариантом из инициалов. */
export function Avatar({ name, src, size = "normal" }: Props) {
  const [failed, setFailed] = useState(false);
  const cls = `avatar ${size === "small" ? "small" : ""}`;
  if (src && !failed) {
    return <img className={cls} src={src} alt="" onError={() => setFailed(true)} />;
  }
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className={`${cls} initials`} style={{ background: tone(name), color: "var(--ink)" }} aria-hidden="true">
      {initials}
    </span>
  );
}
