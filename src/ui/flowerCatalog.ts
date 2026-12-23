// The flower catalog: a dialog that lists what each month can show, so the
// flowers are not only reachable one week at a time (or through ?obj=). A
// press puts that flower in the vase and closes the dialog.

import type { Arrangement, CalendarMonth } from "../engine/arrangements";
import { el } from "./dom";

export interface CatalogView {
  months: readonly CalendarMonth[];
  /** What the weekly rotation shows now. */
  weeklyId: string;
  /** What stands in the vase now. */
  shownId: string;
}

export interface FlowerCatalog {
  open(view: CatalogView): void;
}

// The sunflower draws its own colors and lists none.
const DEFAULT_SWATCH_HEX = 0xf2b632;

function swatch(arrangement: Arrangement): HTMLElement {
  const dot = el("span", { class: "swatch", "aria-hidden": "true" });
  const hex = arrangement.flora.paletteHex[0] ?? DEFAULT_SWATCH_HEX;
  dot.style.backgroundColor = `#${hex.toString(16).padStart(6, "0")}`;
  return dot;
}

export function createFlowerCatalog(
  mount: HTMLElement,
  onPick: (arrangement: Arrangement) => void,
): FlowerCatalog {
  const list = el("div", { class: "months" });
  const dialog = el(
    "dialog",
    { class: "catalog", "aria-labelledby": "catalog-title" },
    el(
      "div",
      { class: "catalog-head" },
      el("h2", { id: "catalog-title" }, "花の図鑑"),
      el(
        "button",
        {
          type: "button",
          class: "close",
          "aria-label": "花の図鑑を閉じる",
          click: () => dialog.close(),
        },
        "×",
      ),
    ),
    el("p", {}, "花は週ごとに入れ替わります。押すと、その花を花瓶に生けます。"),
    list,
  );
  // The dialog itself is only hit outside its content: on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  mount.append(dialog);

  function flowerButton(arrangement: Arrangement, view: CatalogView, thisMonth: boolean): HTMLElement {
    const button = el(
      "button",
      {
        type: "button",
        "aria-current": arrangement.id === view.shownId ? "true" : false,
        click: () => {
          onPick(arrangement);
          // Last: closing hands focus back to the info card, which by now
          // carries the new flower's name for a screen reader to announce.
          dialog.close();
        },
      },
      swatch(arrangement),
      arrangement.name,
      thisMonth && arrangement.id === view.weeklyId ? el("small", {}, "今週の花") : null,
    );
    return el("li", {}, button);
  }

  return {
    open(view: CatalogView): void {
      list.replaceChildren(
        ...view.months.map(({ month, arrangements }, i) =>
          el(
            "section",
            { "aria-labelledby": `catalog-month-${month}` },
            el("h3", { id: `catalog-month-${month}` }, i === 0 ? `${month}月（今月）` : `${month}月`),
            el("ul", {}, ...arrangements.map((a) => flowerButton(a, view, i === 0))),
          ),
        ),
      );
      dialog.showModal();
      dialog.scrollTop = 0;
    },
  };
}
