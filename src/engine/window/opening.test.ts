import { WINDOW, isOpen, openingPoint } from "./opening";

describe("isOpen", () => {
  it("lets light through the middle of every pane", () => {
    for (let i = 0; i < WINDOW.columns; i++) {
      for (let j = 0; j < WINDOW.rows; j++) {
        const u = -WINDOW.halfWidth + ((i + 0.5) * 2 * WINDOW.halfWidth) / WINDOW.columns;
        const v = -WINDOW.halfHeight + ((j + 0.5) * 2 * WINDOW.halfHeight) / WINDOW.rows;
        expect(isOpen(u, v)).toBe(true);
      }
    }
  });

  it("blocks light on the bars and outside the opening", () => {
    expect(isOpen(0, 0.05)).toBe(false); // the vertical bar
    expect(isOpen(0.3, WINDOW.halfHeight / 3)).toBe(false); // a horizontal bar
    expect(isOpen(WINDOW.halfWidth + 0.01, 0)).toBe(false);
    expect(isOpen(0.3, -WINDOW.halfHeight - 0.01)).toBe(false);
  });

  it("is open right up to the frame", () => {
    expect(isOpen(WINDOW.halfWidth - 0.001, 0)).toBe(true);
    expect(isOpen(-WINDOW.halfWidth + 0.001, 0)).toBe(true);
  });
});

describe("openingPoint", () => {
  it("always lands on glass and reaches every pane", () => {
    const panes = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const [u, v] = openingPoint(i, 2, 3);
      expect(isOpen(u, v)).toBe(true);
      const column = Math.floor(((u + WINDOW.halfWidth) / (2 * WINDOW.halfWidth)) * WINDOW.columns);
      const row = Math.floor(((v + WINDOW.halfHeight) / (2 * WINDOW.halfHeight)) * WINDOW.rows);
      panes.add(`${column}/${row}`);
    }
    expect(panes.size).toBe(WINDOW.columns * WINDOW.rows);
  });
});
