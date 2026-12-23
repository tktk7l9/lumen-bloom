import { angleBetweenDeg, toWindowAxes, windowAzimuthDeg, windowLightDirection } from "./windowSun";

const TOKYO = 35.7;
const SYDNEY = -33.9;

describe("window orientation", () => {
  it("faces the equator", () => {
    expect(windowAzimuthDeg(TOKYO)).toBe(180);
    expect(windowAzimuthDeg(0)).toBe(180);
    expect(windowAzimuthDeg(SYDNEY)).toBe(0);
  });

  it("puts the morning sun on the left in Tokyo and on the right in Sydney", () => {
    expect(toWindowAxes(90, 10, TOKYO)[0]).toBeLessThan(-0.9);
    expect(toWindowAxes(270, 10, TOKYO)[0]).toBeGreaterThan(0.9);
    expect(toWindowAxes(90, 10, SYDNEY)[0]).toBeGreaterThan(0.9);
  });

  it("looks straight out at a noon sun", () => {
    const [x, y, z] = toWindowAxes(180, 0, TOKYO);
    expect(x).toBeCloseTo(0, 10);
    expect(y).toBeCloseTo(0, 10);
    expect(z).toBeCloseTo(-1, 10);
  });
});

describe("windowLightDirection", () => {
  it("is a unit vector that always comes in through the glass", () => {
    for (let az = 0; az < 360; az += 15) {
      for (const alt of [0, 20, 45, 70, 90]) {
        const d = windowLightDirection(az, alt, TOKYO);
        expect(Math.hypot(...d)).toBeCloseTo(1, 10);
        expect(d[2]).toBeLessThan(-0.45);
      }
    }
  });

  it("leaves a low winter noon sun where it is", () => {
    const truth = toWindowAxes(180, 31, TOKYO);
    expect(angleBetweenDeg(windowLightDirection(180, 31, TOKYO), truth)).toBeLessThan(1);
  });

  it("keeps the side the sun is on, even when it rises behind the wall", () => {
    const [x, , z] = windowLightDirection(60, 5, TOKYO); // midsummer sunrise
    expect(x).toBeLessThan(-0.7);
    expect(z).toBeLessThan(-0.45);
  });

  it("moves without jumps through a day, including straight overhead", () => {
    let previous = windowLightDirection(0, 0, TOKYO);
    for (let i = 1; i <= 360; i++) {
      const next = windowLightDirection(i, 85 * Math.sin((i * Math.PI) / 360), TOKYO);
      expect(angleBetweenDeg(previous, next)).toBeLessThan(3);
      previous = next;
    }
  });
});

describe("angleBetweenDeg", () => {
  it("measures right and zero angles", () => {
    expect(angleBetweenDeg([1, 0, 0], [0, 1, 0])).toBeCloseTo(90, 10);
    expect(angleBetweenDeg([0, 0, 1], [0, 0, 1])).toBe(0);
  });
});
