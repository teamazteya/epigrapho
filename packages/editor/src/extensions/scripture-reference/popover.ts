/*
This file is part of the Epigrapho project, a fork of Notesnook
(https://notesnook.com/)

Copyright (C) 2023 Streetwriters (Private) Limited

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

import { strings } from "@notesnook/intl";
import { renderVerseText } from "../scripture-block/verse-text.js";
import { renderCredit } from "../scripture-block/credit.js";

const SELECTOR = "span[data-scripture-ref]";
/** One popover serves every reference, so one id is enough to point at it. */
const POPOVER_ID = "scripture-popover";
/**
 * How long the popover waits once the pointer leaves. WCAG 1.4.13 asks that
 * what appears on hover can also be reached with the pointer, and the gap
 * between the reference and the box has to be crossable to reach it.
 */
const CLOSE_DELAY = 120;

/** Why what is shown is not the fresh text of the translation asked for. */
export type VerseNotice = "stale" | "fallback";

export type ResolvedVerse = {
  text: string;
  /** The translation the text came from, which is what gets credited. */
  translationId: string;
  notice?: VerseNotice;
};

/**
 * What the popover needs from whichever app is showing it (Fase 8). This
 * package knows the markup and nothing else: the reference stays a USFM
 * string, so the parser is not a dependency here, and where the words come
 * from — a local pack, a saved copy, the network — is the app's business.
 */
export type ScripturePopoverOptions = {
  /** The translation this person reads in, read at the moment of the hover. */
  translation: () => string;
  resolve: (ref: string, translationId: string) => Promise<ResolvedVerse>;
  /** With the text, it also credits borrowed section titles (A7). */
  attributionOf: (translationId: string, text?: string) => string;
  /** "See also" under the verse (A3). Without it the popover is the verse only. */
  crossReferences?: {
    load: (ref: string) => Promise<string[]>;
    /** The name a reader knows a reference by, in the interface's language. */
    label: (ref: string) => string;
    /** Puts the reference in the note, after the one being previewed. */
    insert: (ref: string, after: HTMLElement) => void;
    credit: string;
  };
};

/** How many references "See also" lists before "See all". */
const SEE_ALSO = 5;

let popover: HTMLElement | undefined;
let verseElement: HTMLElement | undefined;
/** The reference the popover describes, so the link can be undone on hide. */
let describing: HTMLElement | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
/** Bumped on every hide, so a slow lookup cannot fill a stale popover. */
let request = 0;

/** What a preview shows, the same in the popover and in the phone's panel. */
type PreviewParts = {
  verse: HTMLElement;
  attribution: HTMLElement;
  notice: HTMLElement;
  seeAlso: HTMLElement;
};

/** What the box around a preview is told while it fills. */
export type PreviewHooks = {
  /** False once the preview has been closed or replaced. */
  current: () => boolean;
  /** The words or "See also" came in, and the box changed size. */
  resized: () => void;
  /** A "See also" reference went into the note. */
  inserted: () => void;
};

function cancelClose() {
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = undefined;
}

/** Leaves the box up long enough for the pointer to travel onto it. */
function scheduleClose() {
  cancelClose();
  closeTimer = setTimeout(hide, CLOSE_DELAY);
}

function appendPreviewParts(element: HTMLElement): PreviewParts {
  const verse = document.createElement("div");
  verse.className = "scripture-popover-text";
  verse.dataset.testId = "scripture-popover-text";

  const attribution = document.createElement("div");
  attribution.className = "scripture-popover-attribution";
  attribution.dataset.testId = "scripture-popover-attribution";

  // Why this is not the fresh text of what was asked for reads at full
  // strength, not as fine print trailing the credit: it is the one line here
  // that changes what the reader should trust.
  const notice = document.createElement("div");
  notice.className = "scripture-popover-notice";
  notice.dataset.testId = "scripture-popover-notice";
  notice.hidden = true;

  const seeAlso = document.createElement("div");
  seeAlso.className = "scripture-popover-see-also";
  seeAlso.dataset.testId = "scripture-popover-see-also";
  seeAlso.hidden = true;

  element.append(verse, attribution, notice, seeAlso);
  return { verse, attribution, notice, seeAlso };
}

function createPopover() {
  // Everything about how this looks is in styles.css, beside the block's. Only
  // where it sits is worked out here, because only that changes per hover.
  const element = document.createElement("div");
  element.id = POPOVER_ID;
  element.className = "scripture-popover";
  element.setAttribute("role", "tooltip");
  element.dataset.testId = "scripture-popover";
  // The box is reachable with the pointer: moving onto it keeps it open, and
  // leaving it closes it the same way leaving the reference does.
  element.addEventListener("pointerenter", cancelClose);
  // A finger leaves every time it lifts; touching outside is what closes then.
  element.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") scheduleClose();
  });
  document.body.append(element);
  return element;
}

function place(target: HTMLElement) {
  if (!popover) return;
  const anchor = target.getBoundingClientRect();
  const gap = 6;
  // A phone's keyboard covers the page without shrinking the window; only the
  // visual viewport ends where the keyboard starts.
  const viewport = window.visualViewport;
  const bottom = viewport
    ? viewport.offsetTop + viewport.height
    : window.innerHeight;
  const spaceBelow = bottom - anchor.bottom - 2 * gap;
  const spaceAbove = anchor.top - 2 * gap;
  const room = Math.max(spaceBelow, spaceAbove);

  // A long passage in a short window fits on neither side. Pulling the box
  // back inside the window would cover the reference it describes, so the
  // words get shorter instead and scroll within; the credit stays in view.
  if (verseElement) verseElement.style.maxHeight = "";
  let size = popover.getBoundingClientRect();
  if (verseElement && size.height > room) {
    const words = verseElement.getBoundingClientRect().height;
    verseElement.style.maxHeight = `${Math.max(
      48,
      words - (size.height - room)
    )}px`;
    size = popover.getBoundingClientRect();
  }

  const fitsBelow = size.height <= spaceBelow;
  const top =
    fitsBelow || spaceBelow >= spaceAbove
      ? anchor.bottom + gap
      : Math.max(gap, anchor.top - gap - size.height);
  const left = Math.min(
    Math.max(gap, anchor.left),
    Math.max(gap, window.innerWidth - size.width - gap)
  );

  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;

  // The box can still grow after it has been placed: a longer verse rewraps,
  // a font finishes loading. Measuring once more and pulling it back is
  // cheaper and surer than trying to predict the final size, and a popover
  // hanging off the edge of the window is unreadable.
  const placed = popover.getBoundingClientRect();
  const overflow = placed.right - (window.innerWidth - gap);
  if (overflow > 0) popover.style.left = `${Math.max(gap, left - overflow)}px`;
}

/** The line that explains a saved copy or a substitute translation. */
function noticeFor(notice: string | undefined, translationId: string) {
  if (notice === "stale") return strings.scriptureSavedCopy(translationId);
  if (notice === "fallback")
    return strings.scriptureShowingInstead(translationId);
  return "";
}

function hide() {
  cancelClose();
  request++;
  // The reference stops pointing at a box that is no longer there.
  describing?.removeAttribute("aria-describedby");
  describing = undefined;
  popover?.remove();
  popover = undefined;
  verseElement = undefined;
}

/** The references a verse points to, five at first and all on request. */
function fillSeeAlso(
  seeAlso: HTMLElement,
  refs: string[],
  target: HTMLElement,
  options: NonNullable<ScripturePopoverOptions["crossReferences"]>,
  hooks: PreviewHooks,
  all = false
) {
  if (!refs.length) return;
  const heading = document.createElement("div");
  heading.className = "scripture-popover-see-also-heading";
  heading.textContent = strings.crossReferences.seeAlso();

  const list = document.createElement("div");
  list.className = "scripture-popover-see-also-list";
  for (const ref of all ? refs : refs.slice(0, SEE_ALSO)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.scriptureRef = ref;
    button.textContent = options.label(ref);
    button.title = strings.crossReferences.insert();
    button.addEventListener("click", () => {
      options.insert(ref, target);
      hooks.inserted();
    });
    list.append(button);
  }

  const children: HTMLElement[] = [heading, list];
  if (!all && refs.length > SEE_ALSO) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "scripture-popover-see-all";
    more.dataset.testId = "scripture-popover-see-all";
    more.textContent = strings.crossReferences.seeAll(refs.length);
    more.addEventListener("click", () => {
      fillSeeAlso(seeAlso, refs, target, options, hooks, true);
      hooks.resized();
    });
    children.push(more);
  }
  const credit = document.createElement("div");
  credit.className = "scripture-popover-attribution";
  credit.textContent = options.credit;
  children.push(credit);

  seeAlso.replaceChildren(...children);
  seeAlso.hidden = false;
}

/**
 * Builds the preview of `target` inside `element` and fills it as the words
 * arrive: the verse, its credit, why it is not the fresh text when it is not,
 * and "See also". Resolves once everything is in, or once it stopped being
 * current.
 */
export async function fillScripturePreview(
  element: HTMLElement,
  target: HTMLElement,
  options: ScripturePopoverOptions,
  hooks: PreviewHooks
) {
  const ref = target.getAttribute("data-scripture-ref");
  if (!ref) return;
  const parts = appendPreviewParts(element);
  // Read now, not once: the person can change it between two previews.
  const translationId = options.translation();
  parts.verse.textContent = "…";
  renderCredit(parts.attribution, options.attributionOf(translationId));

  let verse: ResolvedVerse = { text: "", translationId };
  try {
    verse = await options.resolve(ref, translationId);
  } catch (error) {
    console.error("could not read the verse", error);
  }
  // The preview may have been closed while the pack was being read.
  if (!hooks.current()) return;

  renderVerseText(
    parts.verse,
    verse.text || strings.scriptureNoTextForRef(translationId)
  );
  // Credit what was actually served; the notice below it says why that is not
  // the fresh text of what was asked for.
  renderCredit(
    parts.attribution,
    options.attributionOf(verse.translationId, verse.text)
  );
  const notice = noticeFor(verse.notice, verse.translationId);
  parts.notice.textContent = notice;
  parts.notice.hidden = !notice;

  if (options.crossReferences) {
    // The verse is in: measured now, so the box is never drawn off the window
    // while "See also" is still being read.
    hooks.resized();
    const refs = await options.crossReferences
      .load(ref)
      .catch(() => [] as string[]);
    if (!hooks.current()) return;
    fillSeeAlso(parts.seeAlso, refs, target, options.crossReferences, hooks);
  }
  hooks.resized();
}

async function show(target: HTMLElement, options: ScripturePopoverOptions) {
  cancelClose();
  // Re-entering the same reference — the pointer wobbling, the caret moving
  // inside it — is not a new request.
  if (describing === target && popover) return;

  const ref = target.getAttribute("data-scripture-ref");
  if (!ref) return;

  hide();
  const current = request;
  const element = createPopover();
  popover = element;
  // Which reference is on show, so a reader — or a test — can tell one
  // popover from the next instead of guessing by its text.
  element.dataset.scriptureRef = ref;
  // A screen reader stays on the reference and reads the verse as its
  // description; until the words arrive there is nothing worth reading.
  element.setAttribute("aria-busy", "true");
  describing = target;
  target.setAttribute("aria-describedby", POPOVER_ID);

  const filling = fillScripturePreview(element, target, options, {
    current: () => current === request,
    // Placed again whenever the words change its size: the box was measured
    // at its loading size and the words almost always make it wider. Doing
    // it here rather than on the next frame means there is never a frame in
    // which the popover is drawn hanging off the edge of the window.
    resized: () => place(target),
    inserted: hide
  });
  verseElement =
    element.querySelector<HTMLElement>(".scripture-popover-text") ?? undefined;
  place(target);
  await filling;
  if (current === request) element.setAttribute("aria-busy", "false");
}

/**
 * The reference the caret sits inside, if it is one this popover serves.
 *
 * Strictly inside: a caret resting against either edge is someone typing next
 * to a reference, and the verse rising over their words while they write is
 * exactly what the preview must not do.
 */
function referenceOf(selection: Selection | null, within: HTMLElement) {
  const node = selection?.focusNode;
  if (!node || node.nodeType !== Node.TEXT_NODE) return undefined;
  const offset = selection?.focusOffset ?? 0;
  if (offset === 0 || offset === (node.textContent?.length ?? 0))
    return undefined;

  const reference = node.parentElement?.closest?.(SELECTOR);
  return reference && within.contains(reference)
    ? (reference as HTMLElement)
    : undefined;
}

/**
 * Shows the verse a reference points at when the pointer rests on it, when it
 * is tapped, or when the caret lands inside it. Returns the cleanup for the
 * caller's effect.
 */
export function attachScripturePopover(
  dom: HTMLElement,
  options: ScripturePopoverOptions,
  {
    clickOpensPanel = false
  }: {
    /**
     * A7, "both": a click opens the passage in the note, so it closes this box
     * and the caret it drops in the reference does not open it again. The
     * keyboard still does.
     */
    clickOpensPanel?: boolean;
  } = {}
) {
  let caretFromPointer = false;
  /** The reference last tapped with a finger, until a key is pressed. */
  let tapped: Element | null | undefined;
  const onPointerOver = (event: PointerEvent) => {
    // A finger passes over references just to scroll; its tap is a click.
    if (event.pointerType === "touch") return;
    const target = (event.target as Element | null)?.closest?.(SELECTOR);
    if (target) void show(target as HTMLElement, options);
  };
  const onClick = (event: MouseEvent) => {
    const target = (event.target as Element | null)?.closest?.(SELECTOR);
    if (target && target === tapped) void show(target as HTMLElement, options);
  };

  const onPointerOut = (event: PointerEvent) => {
    // A finger lifting fires pointerout too, which would close the box a
    // moment after the tap opened it; touching elsewhere closes it instead.
    if (event.pointerType === "touch") return;
    const from = (event.target as Element | null)?.closest?.(SELECTOR);
    const to = (event.relatedTarget as Element | null)?.closest?.(SELECTOR);
    // Heading for the box itself is not leaving: it is how the verse gets read
    // with a magnifier, or selected.
    if (popover?.contains(event.relatedTarget as Node)) return;
    if (from && from !== to) scheduleClose();
  };

  /**
   * The keyboard path. Inside a note the caret is how a person moves, not the
   * tab key, so landing in a reference is what asks for its verse — the same
   * thing resting the pointer on it does.
   */
  const onSelectionChange = () => {
    const target = referenceOf(document.getSelection(), dom);
    if (target && caretFromPointer) return;
    if (target) void show(target, options);
    // A phone drops the caret at the edge of the word that was tapped, which
    // is outside the reference; that is not leaving it.
    else if (describing && describing !== tapped) hide();
  };

  // Dismissable without moving the pointer, which hovering alone is not.
  const onKeyDown = (event: KeyboardEvent) => {
    caretFromPointer = false;
    tapped = undefined;
    if (event.key === "Escape" && popover) hide();
  };

  /**
   * On a phone nothing says the finger has left, so the box would stay up over
   * the note. Touching anywhere else is what closes it — the same gesture that
   * closes everything else on the screen.
   */
  const onPointerDown = (event: PointerEvent) => {
    const node = event.target as Node | null;
    if (!popover?.contains(node))
      tapped =
        event.pointerType === "touch"
          ? (node as Element | null)?.closest?.(SELECTOR)
          : undefined;
    if (clickOpensPanel && dom.contains(node)) {
      caretFromPointer = true;
      if ((node as Element | null)?.closest?.(SELECTOR)) return hide();
    }
    if (!popover) return;
    if (popover.contains(node)) return;
    // Tapping another reference is a new preview, not a dismissal.
    if ((node as Element | null)?.closest?.(SELECTOR)) return;
    hide();
  };

  dom.addEventListener("pointerover", onPointerOver);
  dom.addEventListener("pointerout", onPointerOut);
  dom.addEventListener("click", onClick);
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerdown", onPointerDown, true);
  // The popover is fixed to the viewport, so anything that moves the text
  // under it moves the box with it, and closes it once the reference is out of
  // sight. On a phone the tap that opens it also opens the keyboard, which
  // shrinks the page and scrolls the caret into view: closing on that would
  // close every preview a moment after it opened. Scrolling a long passage
  // inside the box itself is how it gets read. Passive: following never
  // cancels a scroll, and saying so lets the browser scroll without waiting.
  const onScroll = (event: Event) => {
    if (!describing || popover?.contains(event.target as Node)) return;
    const { top, bottom } = describing.getBoundingClientRect();
    if (bottom < 0 || top > window.innerHeight) hide();
    else place(describing);
  };
  // Only moved: the keyboard covers the reference for a moment, until the
  // editor scrolls the caret back into view.
  const onResize = () => describing && place(describing);
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);

  return () => {
    dom.removeEventListener("pointerover", onPointerOver);
    dom.removeEventListener("pointerout", onPointerOut);
    dom.removeEventListener("click", onClick);
    document.removeEventListener("selectionchange", onSelectionChange);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", onResize);
    window.visualViewport?.removeEventListener("resize", onResize);
    hide();
  };
}
