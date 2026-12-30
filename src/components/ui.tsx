"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import { ElixirSpinner } from "./ArenaLoader";
import { CharacterArt } from "./CharacterArt";
import { celebrate, motionAllowed } from "../lib/arenaMoves";
import { hdCardArt } from "../lib/hdArt";
import { ChevronLeft, ChevronRight, CloseX, RefreshCw, Search, X } from "./GameGlyphs";

/*
 * The one set of building blocks every screen uses. A new screen should not need its own
 * button, switch, search box, heading, message, dialog or progress bar.
 */

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/* --- Buttons ---------------------------------------------------------------- */

const BUTTON_CLASS = { primary: "ri-button", secondary: "ri-button-secondary", text: "ri-text-button", plain: "" } as const;
type ButtonVariant = keyof typeof BUTTON_CLASS;

/** `busy` swaps the icon for the elixir drop, blocks a second press and tells assistive tech. */
export function Button({
  variant = "primary",
  busy = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean; icon?: ReactNode }) {
  return (
    <button {...rest} type={type} className={cx(BUTTON_CLASS[variant], className)} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <ElixirSpinner size={20} /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant }) {
  return <a {...rest} className={cx(BUTTON_CLASS[variant], className)}>{children}</a>;
}

/* --- Switches --------------------------------------------------------------- */

/** A row of choices with one highlight that slides to whichever is picked. */
export function Segmented({
  label,
  role = "group",
  className,
  bare = false,
  children,
}: {
  label: string;
  role?: "group" | "tablist";
  /** Leaves the look to `className`; only the sliding highlight is shared. */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useBrowserLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const place = () => {
      const active = element.querySelector<HTMLElement>(":scope > button.is-active");
      if (!active || !active.offsetWidth) {
        delete element.dataset.thumb;
        return;
      }
      element.style.setProperty("--thumb-x", active.offsetLeft + "px");
      element.style.setProperty("--thumb-y", active.offsetTop + "px");
      element.style.setProperty("--thumb-w", active.offsetWidth + "px");
      element.style.setProperty("--thumb-h", active.offsetHeight + "px");
      // The first placement is instant; only later moves slide.
      if (!element.dataset.thumb) {
        element.dataset.thumb = "set";
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (element.dataset.thumb) element.dataset.thumb = "ready";
        }));
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  });
  return (
    <div ref={root} className={cx(!bare && "ri-ownership-toggle", "ri-segmented", className)} role={role} aria-label={label}>
      {children}
      <span className="ri-seg-thumb" aria-hidden="true" />
    </div>
  );
}

export function Segment({
  active,
  tab = false,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean; tab?: boolean }) {
  return (
    <button
      {...rest}
      type="button"
      {...(tab ? { role: "tab", "aria-selected": active } : { "aria-pressed": active })}
      className={cx(className, active && "is-active")}
    >
      {children}
    </button>
  );
}

/** Free-standing filter or sort choice, for rows that wrap or scroll. */
export function Pill({ active, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button {...rest} type="button" aria-pressed={active} className={cx("ri-pill", className, active && "is-active")}>
      {children}
    </button>
  );
}

/** Page numbers with a step on either side. */
export function Pager({ label, page, pages, onChange }: { label: string; page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="ri-pager" aria-label={label}>
      <Button variant="secondary" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} aria-hidden="true" /></Button>
      <div role="group" aria-label="Pages">
        {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
          <button key={number} type="button" className={"ri-pill" + (number === page ? " is-active" : "")} aria-current={number === page ? "page" : undefined} onClick={() => onChange(number)}>{number}</button>
        ))}
      </div>
      <Button variant="secondary" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={15} aria-hidden="true" /></Button>
    </nav>
  );
}

/* --- Search ----------------------------------------------------------------- */

export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <label className={cx("ri-search-field", className)}>
      <Search size={19} aria-hidden="true" />
      <input
        ref={input}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label={"Clear: " + label}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

/* --- Headings --------------------------------------------------------------- */

export function PanelHead({
  title,
  sub,
  id,
  level = 2,
  className,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  id?: string;
  level?: 2 | 3 | 4;
  className?: string;
  /** Controls on the far side of the heading. */
  children?: ReactNode;
}) {
  const Heading = ("h" + level) as "h2" | "h3" | "h4";
  return (
    <div className={cx("ri-section-title", className)}>
      <div>
        <Heading id={id}>{title}</Heading>
        {sub != null && <p>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/* --- Messages --------------------------------------------------------------- */

/** Something went wrong or needs attention. Always offers the way forward when there is one. */
export function Notice({
  tone = "error",
  title,
  children,
  onRetry,
  retrying = false,
  className,
}: {
  tone?: "error" | "warn";
  title?: ReactNode;
  children?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("ri-alert ri-notice", "is-" + tone, className)} role={tone === "error" ? "alert" : "status"}>
      <CharacterArt className="ri-notice-art" name={tone === "error" ? "Skeletons" : "Goblins"} />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
      {onRetry && <Button variant="secondary" busy={retrying} icon={<RefreshCw size={17} aria-hidden="true" />} onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** A row that folds open. Its body is a function, built the first time it is opened, so long lists stay light. */
export function Unfold({ summary, className, children }: { summary: ReactNode; className?: string; children: () => ReactNode }) {
  const [met, setMet] = useState(false);
  return (
    <details className={className} onToggle={(event) => event.currentTarget.open && setMet(true)}>
      <summary onClick={() => setMet(true)}>{summary}</summary>
      {met && children()}
    </details>
  );
}

/** Nothing to show here yet. */
export function EmptyState({
  title,
  children,
  character = "Goblin Gang",
  action,
  className,
}: {
  title?: ReactNode;
  children?: ReactNode;
  character?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("ri-empty ri-empty-scene", className)}>
      <CharacterArt className="ri-empty-art" name={character} />
      {title && <strong>{title}</strong>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/* --- Dialog ----------------------------------------------------------------- */

/** Native dialog: traps focus, closes on Escape or a click outside, and stops the page behind from scrolling. */
export function Modal({
  label,
  onClose,
  className,
  children,
}: {
  label: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  /** Lets the dialog leave before it is removed. */
  function leave() {
    const element = dialog.current;
    if (!element?.open || element.dataset.leaving) return;
    if (!motionAllowed()) {
      element.close();
      return;
    }
    element.dataset.leaving = "";
    const exit = element.animate([{}, { opacity: 0, scale: ".94", translate: "0 24px" }], { duration: 150, easing: "ease-in", fill: "forwards" });
    const close = () => element.close();
    exit.finished.then(close, close);
  }
  return (
    <dialog
      ref={dialog}
      className={cx("ri-modal", className)}
      aria-label={label}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
    >
      <div className="ri-modal-body">{children}</div>
    </dialog>
  );
}

export function CloseButton({ label = "Close", onClick, className }: { label?: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={cx("ri-close", className)} aria-label={label} onClick={onClick}>
      <CloseX size={24} />
    </button>
  );
}

/* --- Bars and numbers ------------------------------------------------------- */

/** The coloured part of a progress bar. It fills the first time it is seen. */
export function Fill({ pct, className }: { pct: number; className?: string }) {
  const width = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return <span className={cx("ri-fill", className)} style={{ width: width + "%" } as CSSProperties} />;
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/;

/** Counts up to the first number in the text, then again from the old value whenever it changes. */
export function CountUp({ children, cheer = false }: { children: string | number; /** Throws confetti when the number goes up while on screen. */ cheer?: boolean }) {
  const text = String(children);
  const root = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  useEffect(() => {
    const element = root.current;
    const match = text.match(NUMBER);
    if (!element || !match) return;
    const target = Number(match[0].replace(/,/g, ""));
    const from = last.current;
    last.current = target;
    if (target === from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const digits = match[0].split(".")[1]?.length ?? 0;
    // Indian and Western grouping both appear in the app, so follow the text's own separators.
    const locale = /,\d\d,/.test(match[0]) ? "en-IN" : "en-US";
    const grouped = match[0].includes(",");
    const write = (value: number) => {
      const shown = value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouped });
      element.textContent = text.replace(match[0], shown);
    };
    let frame = 0;
    const run = () => {
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 850);
        if (t >= 1) {
          element.textContent = text;
          if (cheer && from > 0 && target > from) celebrate(element);
          return;
        }
        write(from + (target - from) * (1 - (1 - t) ** 4));
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      run();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      element.textContent = text;
    };
  }, [text, cheer]);
  return <span ref={root} className="ri-count" key={text}>{text}</span>;
}

/* --- Card pictures ---------------------------------------------------------- */

const CARD_BACK = "/brand/card-back.svg";

/**
 * A card picture that shimmers while it downloads and turns into a card back if it never arrives.
 * Uses the sharp local copy when there is one. That copy is the only candidate and is marked 2x, so
 * every screen gets it and layouts still see the official 285 × 420.
 */
export function CardImage({
  src,
  fallback,
  alt = "",
  loading = "lazy",
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onLoad" | "onError"> & { src: string; fallback?: string }) {
  const hd = hdCardArt(src);
  return (
    <img
      {...rest}
      key={src}
      ref={(element) => {
        if (element?.complete && element.naturalWidth) element.dataset.art = "ready";
      }}
      {...(hd ? { srcSet: hd + " 2x" } : { src })}
      alt={alt}
      loading={loading}
      decoding="async"
      data-art="loading"
      onLoad={(event) => {
        if (event.currentTarget.dataset.art !== "missing") event.currentTarget.dataset.art = "ready";
      }}
      onError={(event) => {
        const element = event.currentTarget;
        if (element.hasAttribute("srcset")) {
          element.removeAttribute("srcset");
          element.src = src;
        } else if (fallback && fallback !== src && element.dataset.tried !== "1") {
          element.dataset.tried = "1";
          element.src = fallback;
        } else if (element.dataset.art !== "missing") {
          element.dataset.art = "missing";
          element.src = CARD_BACK;
        }
      }}
    />
  );
}

