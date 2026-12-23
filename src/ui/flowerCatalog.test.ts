// @vitest-environment jsdom
import { getAllByRole, getByRole, queryByRole, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findArrangement, flowerCalendar } from "../engine/arrangements";
import { installDialogStub } from "../test/dialog";
import { createFlowerCatalog, type CatalogView } from "./flowerCatalog";

installDialogStub();

const DECEMBER = new Date(2026, 11, 23);

let mount: HTMLElement;

beforeEach(() => {
  mount = document.createElement("div");
  document.body.append(mount);
});

afterEach(() => {
  mount.remove();
});

function view(overrides: Partial<CatalogView> = {}): CatalogView {
  return { months: flowerCalendar(DECEMBER), weeklyId: "suisen", shownId: "suisen", ...overrides };
}

describe("createFlowerCatalog", () => {
  it("lists twelve months from this one, each with its flowers", () => {
    createFlowerCatalog(mount, vi.fn()).open(view());

    const dialog = getByRole(mount, "dialog", { name: "花の図鑑" });
    const months = getAllByRole(dialog, "heading", { level: 3 }).map((h) => h.textContent);
    expect(months).toHaveLength(12);
    expect(months.slice(0, 2)).toEqual(["12月（今月）", "1月"]);
    const june = within(dialog).getByRole("region", { name: "6月" });
    expect(within(june).getAllByRole("button")).toHaveLength(8);
    expect(within(june).getByRole("button", { name: findArrangement("hydrangea")!.name })).toBeTruthy();
  });

  it("marks this week's flower in this month only, and the one on display wherever it is listed", () => {
    createFlowerCatalog(mount, vi.fn()).open(view({ shownId: "tulip" }));

    // 水仙 is in season in December, January and February.
    expect(getAllByRole(mount, "button", { name: /今週の花/ })).toHaveLength(1);
    const current = getAllByRole(mount, "button").filter((b) => b.getAttribute("aria-current"));
    expect(current.map((b) => b.textContent)).toEqual(["チューリップ", "チューリップ"]);
  });

  it("shows each flower's color, also for the sunflower, which lists none", () => {
    createFlowerCatalog(mount, vi.fn()).open(view());
    const color = (name: string) =>
      getAllByRole(mount, "button", { name })[0].querySelector<HTMLElement>(".swatch")!.style
        .backgroundColor;
    expect(color("ひまわり")).toBe("rgb(242, 182, 50)");
    expect(color("アマリリス")).toBe("rgb(212, 42, 42)");
  });

  it("closes and reports the pick", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    createFlowerCatalog(mount, onPick).open(view());

    await user.click(getByRole(mount, "button", { name: "アマリリス" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(findArrangement("amaryllis"));
    expect(queryByRole(mount, "dialog")).toBeNull();
  });

  it("closes without a pick from × and from the backdrop, not from the text", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const catalog = createFlowerCatalog(mount, onPick);

    catalog.open(view());
    await user.click(getByRole(mount, "button", { name: "花の図鑑を閉じる" }));
    expect(queryByRole(mount, "dialog")).toBeNull();

    catalog.open(view());
    await user.click(getByRole(mount, "heading", { name: "花の図鑑" }));
    expect(getByRole(mount, "dialog")).toBeTruthy();
    await user.click(getByRole(mount, "dialog"));
    expect(queryByRole(mount, "dialog")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });
});
