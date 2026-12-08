import logo from "../assets/sezim-logo.png";

/** Шапка экранов записи: логотип sezim и декоративные иконки как на главной. */
export function Brand({ step }: { step?: 1 | 2 | 3 }) {
  return (
    <div className="brand-bar">
      <img className="brand-logo" src={logo} alt="sezim" />
      {step ? (
        <span className="brand-step">Шаг {step} из 3</span>
      ) : (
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
      )}
    </div>
  );
}
