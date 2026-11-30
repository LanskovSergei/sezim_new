import logo from "../assets/sezim-logo.png";

/** Шапка экранов записи: логотип sezim и номер шага. */
export function Brand({ step }: { step?: 1 | 2 | 3 }) {
  return (
    <div className="brand-bar">
      <img className="brand-logo" src={logo} alt="sezim" />
      {step && <span className="brand-step">Шаг {step} из 3</span>}
    </div>
  );
}
