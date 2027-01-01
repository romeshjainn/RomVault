import type { CardReminderSettings, CreditCard, VaultDocument, Vehicle } from "@/lib/types";
import { expectedCycle, getCardBills, isActiveCard, isOpenBill } from "@/lib/card-bills";
import { dueDateAfter, nextStatementDate } from "@/lib/credit-cards";
import { getDocumentType, reminderWindow } from "@/lib/document-types";
import { formatDayMonth, formatInr, formatShortDate, localDateIso } from "@/lib/format";
import { documentExpiry, linkedInsuranceDocument, vehicleName } from "@/lib/vehicles";

export const CARD_BILL_SOURCE = "card-bill";
export const RENEWAL_SOURCE = "renewal";
export const MAX_RENEWAL_NOTIFICATIONS = 100;
const FINAL_NOTICE_DAYS = 7;

export type PlannedNotification = {
  key: string;
  group: string;
  title: string;
  body: string;
  at: number;
  path: string;
};

export type ReminderPlan = { planned: PlannedNotification[]; activeGroups: Set<string> };

type PlanOptions = { settings: CardReminderSettings; showAmounts: boolean; now?: Date };

type Due = { dueDate: string; amount?: number };

function dueDatesOf(card: CreditCard, today: string): Due[] {
  const open: Due[] = getCardBills(card, today).flatMap((bill) =>
    isOpenBill(bill) && bill.dueDate ? [{ dueDate: bill.dueDate, amount: bill.amount }] : []
  );
  const expected = expectedCycle(card, today)?.dueDate;
  if (expected && !open.some((due) => due.dueDate === expected)) open.push({ dueDate: expected });
  if (card.statementDay && card.dueDay && isActiveCard(card)) {
    const dueDate = dueDateAfter(nextStatementDate(card.statementDay, today), card.dueDay);
    if (!open.some((due) => due.dueDate === dueDate)) open.push({ dueDate });
  }
  return open;
}

function reminderTime(dueDate: string, daysBefore: number, hour: number) {
  const [year, month, day] = dueDate.split("-").map(Number);
  return new Date(year, month - 1, day - daysBefore, hour).getTime();
}

function whenText(daysBefore: number) {
  if (daysBefore === 0) return "today";
  return daysBefore === 1 ? "tomorrow" : `in ${daysBefore} days`;
}

function textFor(card: CreditCard, { dueDate, amount }: Due, daysBefore: number, showAmounts: boolean) {
  const when = whenText(daysBefore);
  const date = formatDayMonth(dueDate);
  const shown = amount !== undefined && showAmounts ? formatInr(amount) : undefined;
  if (amount === undefined) {
    return {
      title: `${card.nickname}: check if your bill is ready`,
      body: card.autopay ? `Autopay usually runs around ${date}. Keep enough balance in your account.` : `Payment is usually due around ${date}. Add the bill in Vault when it arrives.`,
    };
  }
  if (card.autopay) {
    return {
      title: `${card.nickname} autopay ${when}`,
      body: shown ? `Keep ${shown} in your account for ${date}.` : `Keep enough balance in your account for ${date}.`,
    };
  }
  const title = `${card.nickname} bill due ${when}`;
  return { title, body: shown ? `${shown} to pay by ${date}.` : `Payment is due on ${date}.` };
}

function offsetsFor(card: CreditCard, days: number[]) {
  if (!card.autopay || days.length === 0) return days;
  const before = days.filter((day) => day > 0);
  return [before.length > 0 ? Math.min(...before) : 0];
}

export function planCardReminders(cards: CreditCard[], { settings, showAmounts, now = new Date() }: PlanOptions): ReminderPlan {
  const planned: PlannedNotification[] = [];
  const activeGroups = new Set<string>();
  if (!settings.enabled) return { planned, activeGroups };
  const today = localDateIso(now);

  for (const card of cards) {
    for (const due of dueDatesOf(card, today)) {
      const group = `${card.id}:${due.dueDate}`;
      activeGroups.add(group);
      for (const daysBefore of offsetsFor(card, settings.days)) {
        const at = reminderTime(due.dueDate, daysBefore, settings.hour);
        if (at <= now.getTime()) continue;
        planned.push({
          key: `${CARD_BILL_SOURCE}:${group}:${daysBefore}`,
          group,
          ...textFor(card, due, daysBefore, showAmounts),
          at,
          path: `/credit-cards?id=${encodeURIComponent(card.id)}`,
        });
      }
    }
  }
  return { planned, activeGroups };
}

type Renewable = { id: string; date: string; window: number; subject: string; verb: "expires" | "is due"; path: string };

const VEHICLE_PAPER_NAMES = { rc: "registration", insurance: "insurance", puc: "PUC", invoice: "paper", service: "paper", other: "paper" } as const;

function safeVehicleName(vehicle: Vehicle) {
  const plain = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const plate = plain(vehicle.registrationNumber);
  const name = vehicleName(vehicle);
  return plate && plain(name).includes(plate) ? "Vehicle" : name;
}

function vehicleRenewables(vehicle: Vehicle, documents: VaultDocument[]): Renewable[] {
  const name = safeVehicleName(vehicle);
  const path = `/vehicle?id=${encodeURIComponent(vehicle.id)}`;
  const electric = vehicle.fuel === "Electric";
  const tracked = [
    { key: "insurance", subject: `${name} insurance`, date: vehicle.insurance.validTill, verb: "expires" },
    { key: "puc", subject: `${name} PUC`, date: electric ? undefined : vehicle.puc?.validTill, verb: "expires" },
    { key: "registration", subject: `${name} registration`, date: vehicle.registration.validTill, verb: "expires" },
    { key: "service", subject: `${name} service`, date: vehicle.service.nextServiceOn, verb: "is due" },
  ] as const;
  const items: Renewable[] = tracked.flatMap(({ key, subject, date, verb }) =>
    date && !(key === "insurance" && linkedInsuranceDocument(vehicle, documents))
      ? [{ id: `${vehicle.id}-${key}`, date, window: reminderWindow({}), subject, verb, path }]
      : []
  );
  for (const file of vehicle.documents ?? []) {
    if (!file.expiresOn || (electric && file.kind === "puc")) continue;
    const date = documentExpiry(vehicle, file);
    if (!date || date !== file.expiresOn) continue;
    if (tracked.some((item) => item.date === date && item.subject.endsWith(VEHICLE_PAPER_NAMES[file.kind]))) continue;
    items.push({ id: `${vehicle.id}-doc-${file.id}`, date, window: reminderWindow({}), subject: `${name} ${VEHICLE_PAPER_NAMES[file.kind]}`, verb: "expires", path });
  }
  return items;
}

type RenewalOptions = { hour: number; now?: Date };

export function planRenewalReminders(documents: VaultDocument[], vehicles: Vehicle[], { hour, now = new Date() }: RenewalOptions): ReminderPlan {
  const planned: PlannedNotification[] = [];
  const activeGroups = new Set<string>();
  const items: Renewable[] = documents.flatMap((doc) => {
    if (!doc.expiresOn) return [];
    const config = getDocumentType(doc.type);
    const subject = config.id === "custom" ? "A document" : config.label;
    const path = `/documents?id=${encodeURIComponent(doc.id)}`;
    return [{ id: doc.id, date: doc.expiresOn, window: reminderWindow(doc), subject, verb: "expires" as const, path }];
  });
  for (const vehicle of vehicles) items.push(...vehicleRenewables(vehicle, documents));

  for (const item of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    const group = `${item.id}:${item.date}`;
    activeGroups.add(group);
    for (const daysBefore of new Set([item.window, Math.min(item.window, FINAL_NOTICE_DAYS), 0])) {
      const at = reminderTime(item.date, daysBefore, hour);
      if (at <= now.getTime()) continue;
      planned.push({
        key: `${RENEWAL_SOURCE}:${group}:${daysBefore}`,
        group,
        title: `${item.subject} ${item.verb} ${whenText(daysBefore)}`,
        body: `Open Vault to check the ${formatShortDate(item.date)} date.`,
        at,
        path: item.path,
      });
    }
  }
  planned.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  return { planned: planned.slice(0, MAX_RENEWAL_NOTIFICATIONS), activeGroups };
}
