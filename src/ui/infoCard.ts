// Small bottom-right card describing the flower on display. × hides it
// (remembered per browser) — the orchestrator offers an undo toast and a
// restore button so the hide is never a dead end (SHIG 54, 60). It also leads
// to the flower catalog, and back to this week's flower after a pick there.
// ?info=1/0 overrides the stored preference.

import { el } from "./dom";
import { storage } from "./storage";

const DISMISS_KEY = "lumen-bloom:info-hidden";

export interface InfoCard {
  /** `picked`: chosen by the viewer rather than by the weekly rotation. */
  render(name: string, description: string, picked: boolean): void;
  /** Whether the user (not a ?info=0 URL) has hidden it. */
  isUserHidden(): boolean;
  /** Bring it back and forget the stored preference. */
  show(): void;
  /** Move keyboard focus to its close button (after an undo / restore). */
  focus(): void;
}

export interface InfoCardActions {
  onUserHide: () => void;
  onOpenCatalog: () => void;
  onBackToWeekly: () => void;
}

export function createInfoCard(
  mount: HTMLElement,
  forced: boolean | null,
  actions: InfoCardActions,
): InfoCard {
  const title = el("div", { class: "title", id: "info-card-title" });
  const body = el("div", { class: "body" });
  const closeButton = el(
    "button",
    { type: "button", class: "close", "aria-label": "花の説明を閉じる" },
    "×",
  );
  const catalogButton = el(
    "button",
    { type: "button", "aria-haspopup": "dialog", click: () => actions.onOpenCatalog() },
    "ほかの花を見る",
  );
  const weeklyButton = el(
    "button",
    {
      type: "button",
      hidden: true,
      click: () => {
        // This button is about to hide itself.
        catalogButton.focus();
        actions.onBackToWeekly();
      },
    },
    "今週の花に戻す",
  );
  // A named <section> (region landmark) rather than <aside>: it lives inside
  // <main>, where a complementary landmark must not be nested (SHIG 94).
  const node = el(
    "section",
    { class: "info-card", hidden: true, "aria-labelledby": "info-card-title" },
    closeButton,
    title,
    body,
    el("div", { class: "actions" }, catalogButton, weeklyButton),
  );

  node.hidden = forced === null ? storage.getItem(DISMISS_KEY) !== null : !forced;
  let userHidden = forced === null && node.hidden;

  closeButton.addEventListener("click", () => {
    node.hidden = true;
    userHidden = true;
    storage.setItem(DISMISS_KEY, "1");
    actions.onUserHide();
  });
  mount.append(node);

  let renderedName: string | null = null;
  let latest: { name: string; description: string } | null = null;

  function paint(): void {
    if (node.hidden || !latest || renderedName === latest.name) return;
    renderedName = latest.name;
    title.textContent = latest.name;
    body.textContent = latest.description;
  }

  return {
    render(name: string, description: string, picked: boolean): void {
      latest = { name, description };
      weeklyButton.hidden = !picked;
      paint();
    },
    isUserHidden: () => userHidden,
    show(): void {
      node.hidden = false;
      userHidden = false;
      storage.removeItem(DISMISS_KEY);
      paint();
    },
    focus(): void {
      if (!node.hidden) closeButton.focus();
    },
  };
}
