import { afterEach, describe, expect, it, vi } from "vitest";
import { daysUntil, formatDate, formatDateTime, formatShortDate, formatTime, formatRelative, newId, nowIso, todayIso } from "@/lib/format";
import { generatePassword } from "@/components/passwords/password-generator";

afterEach(() => vi.useRealTimers());

describe("format time helpers", () => {
  it("uses the real clock", () => {
    vi.useFakeTimers({ now: new Date(2031, 4, 9, 15, 30) });
    expect(todayIso()).toBe("2031-05-09");
    expect(nowIso()).toBe(new Date(2031, 4, 9, 15, 30).toISOString());
    expect(daysUntil("2031-05-19")).toBe(10);
    expect(formatRelative(new Date(2031, 4, 9, 13, 30).toISOString())).toBe("2h ago");
    expect(formatRelative(new Date(2031, 3, 1, 15, 30).toISOString())).toBe("38 days ago");
    expect(formatRelative(new Date(2030, 4, 9, 15, 30).toISOString())).toBe("12 months ago");
  });

  it("formats full ISO timestamps in local time and date-only values as dates", () => {
    const local = new Date(2026, 10, 28, 21, 5);
    expect(formatDateTime(local.toISOString())).toBe("28-11-2026, 9:05 pm");
    expect(formatDateTime("2026-11-28T09:00:00")).toBe("28-11-2026, 9:00 am");
    expect(formatDate(local.toISOString())).toBe("28-11-2026");
    expect(formatDate("2027-03-01")).toBe("01-03-2027");
    expect(formatDate("--03-01")).toBe("01-03");
    expect(formatShortDate("2027-03-01")).toBe("01-03-2027");
    expect(formatTime("00:05")).toBe("12:05 am");
  });

  it("creates crypto-random ids within the server id limit", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId("doc")));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(id).toMatch(/^doc-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(id.length).toBeLessThanOrEqual(64);
    }
  });
});

describe("password generator component logic", () => {
  const all = { upper: true, lower: true, numbers: true, symbols: true };

  it("delegates to the crypto generator with every enabled set present", () => {
    for (let i = 0; i < 50; i++) {
      const password = generatePassword({ length: 20, sets: all, avoidAmbiguous: false });
      expect(password).toHaveLength(20);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[^A-Za-z0-9]/);
    }
  });

  it("avoids look-alike characters when asked, even for long digit-only passwords", () => {
    for (let i = 0; i < 50; i++) {
      const password = generatePassword({ length: 32, sets: all, avoidAmbiguous: true });
      expect(password).toHaveLength(32);
      expect(password).not.toMatch(/[Il1O0o]/);
    }
    const digits = generatePassword({ length: 64, sets: { upper: false, lower: false, numbers: true, symbols: false }, avoidAmbiguous: true });
    expect(digits).toMatch(/^[2-9]{64}$/);
  });
});
