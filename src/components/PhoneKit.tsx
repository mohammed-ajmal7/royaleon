"use client";

import { createContext, useContext, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { motionAllowed } from "../lib/arenaMoves";
import { ChevronDown, SlidersHorizontal } from "./GameGlyphs";
import { Button, CloseButton } from "./ui";

/*
 * What a phone gets instead of a squeezed desktop page. Everything here is laid out by
 * arena/phone.css below 760px; on wider screens each part steps aside and shows its content as is.
 */

const PHONE = "(max-width: 760px)";
const opened = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Turns a section to one of its pages, also before that section is on screen. */
export function openPhonePage(group: string, page: string) {
  opened.set(group, page);
  listeners.forEach((listener) => listener());
}

const OpenPage = createContext<string | null>(null);

/** Swipe: turns the pages under the finger. False when there are none, or no page left on that side. */
export function turnPhonePage(target: Element, step: -1 | 1) {
  const bar = window.matchMedia(PHONE).matches ? target.closest(".ri-pp")?.querySelector(".ri-pp-bar") : null;
  const active = bar?.querySelector(".is-active");
  const next = step > 0 ? active?.nextElementSibling : active?.previousElementSibling;
  if (!(next instanceof HTMLElement)) return false;
  next.click();
  return true;
}

export type PhonePageTab = { id: string; label: string; icon: ReactNode };

/** Splits a long section into pages with a bar that stays in reach. Tap a name or swipe to turn. */
export function PhonePages({ group, label, pages, children }: { group: string; label: string; pages: PhonePageTab[]; children: ReactNode }) {
  const picked = useSyncExternalStore(subscribe, () => opened.get(group), () => undefined);
  const at = Math.max(0, pages.findIndex((page) => page.id === picked));
  const root = useRef<HTMLDivElement>(null);

  function turn(next: number) {
    const element = root.current;
    if (!element || next === at || !pages[next]) return;
    element.dataset.dir = next > at ? "next" : "back";
    openPhonePage(group, pages[next].id);
    requestAnimationFrame(() => {
      const at = element.getBoundingClientRect().top;
      const top = element.closest(".ri-main")?.getBoundingClientRect().top ?? 0;
      // Bring the new page into view when the bar sits low, or its start has scrolled past.
      if (at < top) element.scrollIntoView({ block: "start" });
      else if (at > window.innerHeight * 0.45) element.scrollIntoView({ block: "start", behavior: motionAllowed() ? "smooth" : "auto" });
      element.querySelector(".ri-pp-bar .is-active")?.scrollIntoView({ block: "nearest", inline: "center" });
    });
  }

  return (
    <div ref={root} className="ri-pp">
      <nav className="ri-pp-bar" aria-label={label}>
        {pages.map((page, index) => (
          <button key={page.id} type="button" className={index === at ? "is-active" : ""} aria-current={index === at || undefined} onClick={() => turn(index)}>
            {page.icon}<span>{page.label}</span>
          </button>
        ))}
      </nav>
      <OpenPage.Provider value={pages[at].id}>{children}</OpenPage.Provider>
    </div>
  );
}

/** Content that belongs to one page, or to several. */
export function PhonePage({ on, children }: { on: string | string[]; children: ReactNode }) {
  const open = useContext(OpenPage);
  if (open === null) return children;
  return <div className={"ri-page" + ([on].flat().includes(open) ? " is-open" : "")}>{children}</div>;
}

/** Shows the first few rows of a long list on a phone. The list itself carries the class `ri-pm-list`. */
export function PhoneMore({ first, total, what, children }: { first: 4 | 7 | 12; total: number; what: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={"ri-pm" + (open ? "" : " is-first-" + first)}>
      {children}
      {!open && total > first && <Button variant="secondary" className="ri-pm-more" onClick={() => setOpen(true)}>Show all {total} {what}</Button>}
    </div>
  );
}

/** Filters that sit in the page on a wide screen and slide up from the bottom on a phone. */
export function FilterSheet({ title, summary, count = 0, note, done = "Done", icon, children }: {
  title: string;
  /** What is picked right now, shown on the button. */
  summary?: string;
  /** How many filters differ from their usual setting. */
  count?: number;
  note?: ReactNode;
  done?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const close = () => sheet.current?.hidePopover();
  return (
    <>
      <button type="button" className={"ri-sheet-open" + (count ? " is-on" : "")} popoverTarget={id} aria-haspopup="dialog">
        <i aria-hidden="true">{icon ?? <SlidersHorizontal size={20} />}</i>
        <span><strong>{title}</strong>{summary && <small>{summary}</small>}</span>
        {count > 0 && <b aria-label={count + " active"}>{count}</b>}
      </button>
      <div ref={sheet} id={id} popover="auto" className="ri-sheet" role="group" aria-label={title}>
        <header className="ri-sheet-head"><strong>{title}</strong><CloseButton label={"Close " + title.toLowerCase()} onClick={close} /></header>
        {note && <p className="ri-sheet-note">{note}</p>}
        {children}
        <footer className="ri-sheet-foot"><Button onClick={close}>{done}</Button></footer>
      </div>
    </>
  );
}

/** A titled block that folds to its title on a phone. */
export function PhoneFold({ as: Tag = "section", label, icon, children }: { as?: "section" | "nav"; label: string; icon: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Tag className={"ri-pf" + (open ? " is-open" : "")} aria-label={label}>
      <h3>{icon} {label}</h3>
      <button type="button" className="ri-pf-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{icon}<span>{label}</span><ChevronDown size={16} aria-hidden="true" /></button>
      {children}
    </Tag>
  );
}
