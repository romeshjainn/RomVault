import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diffNotifications, safeAppPath, type ScheduledNotification } from "@/lib/reminders/diff";
import { CARD_BILL_SOURCE, planCardReminders, type ReminderPlan } from "@/lib/reminders/plan";
import { DEFAULT_CARD_REMINDERS, readCardReminders } from "@/lib/reminders/settings";
import type { CreditCard } from "@/lib/types";
import { creditCard } from "../relations/fixtures";

const NOW = new Date(2026, 11, 10, 12);
const bill = { id: "b1", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 1200 };
const card = (extra: Partial<CreditCard> = {}) => creditCard("c1", undefined, { outstanding: 5000, balanceUpdatedOn: "2026-12-08", statements: [bill], ...extra });
const plan = (cards: CreditCard[], extra: Partial<Parameters<typeof planCardReminders>[1]> = {}) =>
  planCardReminders(cards, { settings: DEFAULT_CARD_REMINDERS, showAmounts: true, now: NOW, ...extra });
const forBill = ({ planned }: ReminderPlan, dueDate = "2026-12-25") => planned.filter((entry) => entry.group === `c1:${dueDate}`);
const pendingOf = (entries: ScheduledNotification[]) => entries.map(({ id, extra }) => ({ id, extra }));
const diff = (value: ReminderPlan, pending: { id: number; extra?: unknown }[] = [], extra = {}) =>
  diffNotifications({ source: CARD_BILL_SOURCE, ...value, pending, now: NOW.getTime(), ...extra });

describe("planning", () => {
  it("reminds 5, 3 and 1 days before and on the due date at 9 am local time", () => {
    expect(forBill(plan([card()])).map((entry) => new Date(entry.at))).toEqual([20, 22, 24, 25].map((day) => new Date(2026, 11, day, 9)));
    expect(forBill(plan([card()]))[2]).toMatchObject({ title: "Rewards bill due tomorrow", body: "₹1,200.00 to pay by 25 Dec.", path: "/credit-cards?id=c1" });
  });

  it("skips times that have passed", () => {
    expect(forBill(plan([card()], { now: new Date(2026, 11, 24, 9) }))).toHaveLength(1);
    expect(forBill(plan([card()], { now: new Date(2026, 11, 26) }))).toHaveLength(0);
  });

  it("stops for a paid bill but still covers the next cycle", () => {
    const value = plan([card({ statements: [{ ...bill, paidOn: "2026-12-09" }] })]);
    expect(forBill(value)).toHaveLength(0);
    expect(value.activeGroups.has("c1:2026-12-25")).toBe(false);
    expect(forBill(value, "2027-01-25")).toHaveLength(4);
    expect(forBill(value, "2027-01-25")[0]).toMatchObject({
      title: "Rewards: check if your bill is ready",
      body: "Payment is usually due around 25 Jan. Add the bill in Vault when it arrives.",
    });
  });

  it("keeps amounts out when privacy mode is on", () => {
    expect(JSON.stringify(plan([card()], { showAmounts: false }))).not.toContain("1,200");
  });

  it("sends one reminder for autopay and none when off or without dates", () => {
    expect(forBill(plan([card({ autopay: true })])).map((entry) => entry.title)).toEqual(["Rewards autopay tomorrow"]);
    expect(plan([card()], { settings: { ...DEFAULT_CARD_REMINDERS, enabled: false } }).planned).toEqual([]);
    expect(plan([card({ statements: undefined, statementDay: undefined, dueDay: undefined })]).planned).toEqual([]);
    expect(plan([card({ statements: undefined, outstanding: 0 })]).planned).toEqual([]);
  });

  it("repairs stored settings", () => {
    expect(readCardReminders(undefined)).toEqual(DEFAULT_CARD_REMINDERS);
    expect(readCardReminders({ days: [1, 99], hour: 40 })).toEqual({ enabled: true, days: [1], hour: 9 });
    expect(readCardReminders({ days: [] }).days).toEqual([]);
  });
});

describe("diffing", () => {
  it("schedules once and then does nothing until something changes", () => {
    const { schedule } = diff(plan([card()]));
    expect(new Set(schedule.map((entry) => entry.id)).size).toBe(schedule.length);
    expect(schedule.every(({ id }) => Number.isInteger(id) && id >= 0 && id < 2 ** 31)).toBe(true);
    expect(diff(plan([card()]), pendingOf(schedule))).toEqual({ schedule: [], cancel: [], clear: [] });
  });

  it("reschedules under the same ids when the amount changes", () => {
    const before = diff(plan([card()])).schedule;
    const after = diff(plan([card({ statements: [{ ...bill, amount: 1300 }] })]), pendingOf(before));
    expect(after.schedule.map((entry) => entry.id)).toEqual(before.slice(0, 4).map((entry) => entry.id));
    expect(after.cancel).toEqual([]);
  });

  it("cancels the old dates when a due date moves", () => {
    const before = diff(plan([card()])).schedule;
    const moved = diff(plan([card({ statements: [{ ...bill, dueDate: "2026-12-28" }] })]), pendingOf(before));
    expect(moved.cancel).toEqual(before.slice(0, 4).map((entry) => entry.id));
    expect(moved.schedule).toHaveLength(4);
  });

  it("cancels and clears everything for a paid or deleted bill, including delivered ones", () => {
    const before = diff(plan([card()])).schedule;
    const delivered = { id: 7, extra: { ...before[0].extra, key: "card-bill:c1:2026-12-25:7", at: NOW.getTime() - 1 } };
    const gone = diff(plan([]), [...pendingOf(before), delivered]);
    expect(gone.clear).toEqual([...before.map((entry) => entry.id), 7]);
    expect(gone.cancel).toEqual(gone.clear);
  });

  it("leaves a delivered reminder for an unpaid bill alone", () => {
    const before = diff(plan([card()])).schedule;
    const delivered = { id: 7, extra: { ...before[0].extra, key: "card-bill:c1:2026-12-25:7", at: NOW.getTime() - 1 } };
    expect(diff(plan([card()]), [...pendingOf(before), delivered])).toEqual({ schedule: [], cancel: [], clear: [] });
  });

  it("never touches other sources, or prunes when some items can't be read", () => {
    const before = diff(plan([card()])).schedule;
    const foreign = { id: 9, extra: { ...before[0].extra, source: "other" } };
    expect(diff(plan([]), [foreign, { id: 10 }])).toEqual({ schedule: [], cancel: [], clear: [] });
    expect(diff(plan([]), pendingOf(before), { prune: false }).cancel).toEqual([]);
  });

  it("avoids an id that is already taken and rebuilds everything when forced", () => {
    const before = diff(plan([card()])).schedule;
    const [retry] = diff(plan([card()]), [{ id: before[0].id }]).schedule;
    expect(retry.id).toBe(before[0].id + 1);
    expect(diff(plan([card()]), pendingOf(before), { force: true }).schedule).toEqual(before);
  });

  it("only follows in-app paths", () => {
    expect(safeAppPath("/credit-cards?id=c1")).toBe("/credit-cards?id=c1");
    for (const path of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "", null]) expect(safeAppPath(path)).toBeNull();
  });
});

describe("native scheduling", () => {
  const plugin = {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    areEnabled: vi.fn(async () => ({ value: true })),
    getPending: vi.fn(),
    cancel: vi.fn(async () => undefined),
    cancelAll: vi.fn(async () => undefined),
    removeDeliveredNotificationsById: vi.fn(async () => undefined),
    removeAllDeliveredNotifications: vi.fn(async () => undefined),
    createChannel: vi.fn(async () => undefined),
    schedule: vi.fn(),
    addListener: vi.fn(),
  };
  let pending: { id: number; extra?: unknown }[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    vi.doMock("@capacitor/local-notifications", () => ({ LocalNotifications: plugin }));
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) });
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, getPlatform: () => "android", isPluginAvailable: () => true } });
    pending = [];
    plugin.checkPermissions.mockResolvedValue({ display: "granted" });
    plugin.getPending.mockImplementation(async () => ({ notifications: pending }));
    plugin.schedule.mockImplementation(async ({ notifications }: { notifications: { id: number; extra: unknown }[] }) => {
      for (const entry of notifications) pending = [...pending.filter(({ id }) => id !== entry.id), entry];
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("@capacitor/local-notifications");
  });

  const load = () => import("@/lib/reminders/native");
  const input = () => ({ source: CARD_BILL_SOURCE, ...plan([card()]) });

  it("rebuilds alarms once per launch and then stays quiet", async () => {
    const { syncNotifications } = await load();
    await syncNotifications(input());
    await syncNotifications(input());
    expect(plugin.schedule).toHaveBeenCalledTimes(1);
    expect(plugin.schedule.mock.calls[0][0].notifications[0]).toMatchObject({ isExactNotification: false, schedule: { allowWhileIdle: true } });
    vi.resetModules();
    await (await load()).syncNotifications(input());
    expect(plugin.schedule).toHaveBeenCalledTimes(2);
    expect(pending).toHaveLength(8);
  });

  it("never schedules or prompts without permission, then catches up once allowed", async () => {
    plugin.checkPermissions.mockResolvedValue({ display: "prompt" });
    const { syncNotifications, requestReminderPermission, getReminderPermission } = await load();
    await syncNotifications(input());
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(getReminderPermission()).toBe("prompt");
    plugin.requestPermissions.mockResolvedValue({ display: "granted" });
    plugin.checkPermissions.mockResolvedValue({ display: "granted" });
    expect(await requestReminderPermission()).toBe("granted");
    await syncNotifications(input());
    expect(plugin.schedule).toHaveBeenCalledTimes(1);
  });

  it("still cancels a paid bill's reminders after permission is revoked", async () => {
    const { syncNotifications } = await load();
    await syncNotifications(input());
    plugin.checkPermissions.mockResolvedValue({ display: "denied" });
    await syncNotifications({ source: CARD_BILL_SOURCE, ...plan([]) });
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: pending.map(({ id }) => ({ id })) });
  });

  it("drops a queued sync when the device signs out", async () => {
    const { syncNotifications, cancelAllNotifications } = await load();
    const queued = syncNotifications(input());
    await Promise.all([queued, cancelAllNotifications()]);
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.cancelAll).toHaveBeenCalledTimes(1);
    expect(plugin.removeAllDeliveredNotifications).toHaveBeenCalledTimes(1);
  });

  it("opens the card from a tap once and ignores a replayed launch intent", async () => {
    let tap: (event: unknown) => void = () => undefined;
    plugin.addListener.mockImplementation(async (_name: string, listener: typeof tap) => {
      tap = listener;
      return { remove: vi.fn() };
    });
    const { onReminderTap } = await load();
    const navigate = vi.fn();
    onReminderTap(navigate);
    await vi.waitFor(() => expect(plugin.addListener).toHaveBeenCalled());
    const [{ extra }] = diff(plan([card()])).schedule;
    tap({ notification: { extra } });
    tap({ notification: { extra } });
    tap({ notification: { extra: { ...extra, key: "x", path: "//evil.example" } } });
    tap({ notification: null });
    expect(navigate.mock.calls).toEqual([["/credit-cards?id=c1"]]);
  });

  it("does nothing in a browser", async () => {
    vi.stubGlobal("window", {});
    const { syncNotifications, cancelAllNotifications, requestReminderPermission } = await load();
    await syncNotifications(input());
    await cancelAllNotifications();
    expect(await requestReminderPermission()).toBeNull();
    expect(plugin.getPending).not.toHaveBeenCalled();
  });
});
