import {
  CalendarCheck,
  Car,
  FileBadge,
  FileText,
  Leaf,
  Motorbike,
  ReceiptText,
  Scooter,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { daysUntil, expiryTone, formatDate, formatNumber, plural, todayIso, needsRenewal, type ExpiryTone } from "@/lib/format";
import { reminderWindow } from "@/lib/document-types";
import {
  formatMoneyInput,
  formatRegistration,
  isBlank,
  moneyToInput,
  normalizeEngineNumber,
  normalizeVin,
  parseMoney,
  validateChassisNumber,
  validateDate,
  validateEngineNumber,
  validateLength,
  validateMoney,
  validateOdometer,
  validateRegistration,
} from "@/lib/validation";
import type {
  DocumentFieldSpec,
  FuelType,
  Vehicle,
  VaultDocument,
  VehicleDocument,
  VehicleDocumentKind,
  VehicleTone,
  VehicleType,
} from "@/lib/types";

export type VehicleTypeConfig = {
  id: VehicleType;
  label: string;
  icon: LucideIcon;
  vehicleClass: string;
  specs: DocumentFieldSpec[];
};

const engineSpec: DocumentFieldSpec = { key: "engine", label: "Engine", placeholder: "1493 cc", half: true };
const batterySpec: DocumentFieldSpec = { key: "battery", label: "Battery", placeholder: "2.9 kWh", half: true };
const rangeSpec: DocumentFieldSpec = { key: "range", label: "Range", placeholder: "110 km", half: true };

export const vehicleTypes: VehicleTypeConfig[] = [
  {
    id: "car",
    label: "Car",
    icon: Car,
    vehicleClass: "LMV",
    specs: [
      { key: "body", label: "Body type", placeholder: "SUV", half: true },
      { key: "transmission", label: "Transmission", placeholder: "Automatic", half: true },
      { key: "seating", label: "Seating", placeholder: "5", half: true },
      engineSpec,
    ],
  },
  {
    id: "motorcycle",
    label: "Motorcycle",
    icon: Motorbike,
    vehicleClass: "MCWG",
    specs: [
      { key: "transmission", label: "Gearbox", placeholder: "5-speed manual", half: true },
      { key: "abs", label: "ABS", placeholder: "Dual-channel", half: true },
      engineSpec,
    ],
  },
  {
    id: "scooter",
    label: "Scooter",
    icon: Scooter,
    vehicleClass: "MCWG",
    specs: [
      { key: "storage", label: "Under-seat storage", placeholder: "22 L", half: true },
      { key: "abs", label: "Braking", placeholder: "Front disc, CBS", half: true },
      engineSpec,
    ],
  },
];

export const fuelTypes: FuelType[] = ["Petrol", "Diesel", "Electric", "CNG", "Hybrid"];

export function getVehicleType(id: VehicleType) {
  return vehicleTypes.find((type) => type.id === id) ?? vehicleTypes[0];
}

export function getSpecFields(type: VehicleType, fuel: FuelType) {
  const specs = getVehicleType(type).specs;
  return fuel === "Electric"
    ? specs.flatMap((spec) => (spec.key === "engine" ? [batterySpec, rangeSpec] : [spec]))
    : specs;
}

export const vehicleTones: Record<VehicleTone, string> = {
  blue: "text-cat-identity",
  amber: "text-cat-vehicle",
  teal: "text-cat-contact",
  violet: "text-cat-card",
};

export const toneOrder: VehicleTone[] = ["blue", "amber", "teal", "violet"];

export const documentKinds: Record<VehicleDocumentKind, { label: string; icon: LucideIcon }> = {
  rc: { label: "Registration certificate", icon: FileBadge },
  insurance: { label: "Insurance policy", icon: ShieldCheck },
  puc: { label: "PUC certificate", icon: Leaf },
  invoice: { label: "Purchase invoice", icon: ReceiptText },
  service: { label: "Service record", icon: Wrench },
  other: { label: "Other document", icon: FileText },
};

export type RenewalTone = ExpiryTone | "exempt" | "missing";

export type Renewal = {
  key: "insurance" | "puc" | "registration" | "service";
  label: string;
  icon: LucideIcon;
  date?: string;
  detail?: string;
  tone: RenewalTone;
  status: string;
};

function describe(date: string | undefined, kind: "expiry" | "service", windowDays?: number): Pick<Renewal, "tone" | "status"> {
  const service = kind === "service";
  if (!date) return { tone: "missing", status: "Not added" };
  const days = daysUntil(date);
  if (days < 0) return { tone: "expired", status: service ? `Overdue by ${plural(-days, "day")}` : `Expired ${plural(-days, "day")} ago` };
  const tone = windowDays !== undefined && days > windowDays ? "valid" : expiryTone(days, windowDays);
  if (tone !== "valid") return { tone, status: days === 0 ? (service ? "Due today" : "Expires today") : `${plural(days, "day")} left` };
  return { tone: "valid", status: `${service ? "Due" : "Valid till"} ${formatDate(date)}` };
}

export function linkedInsuranceDocument(vehicle: Vehicle, documents: VaultDocument[] = []) {
  const date = vehicle.insurance.validTill;
  if (!date) return undefined;
  return documents.find(
    (doc) =>
      doc.type === "insurance" &&
      doc.expiresOn === date &&
      (vehicle.links?.some((link) => link.collection === "documents" && link.id === doc.id) ||
        doc.links?.some((link) => link.collection === "vehicles" && link.id === vehicle.id))
  );
}

export function getRenewals(vehicle: Vehicle, documents?: VaultDocument[]): Renewal[] {
  const { insurance, puc, registration, service } = vehicle;
  const linked = linkedInsuranceDocument(vehicle, documents);
  const insuranceWindow = linked && reminderWindow(linked);

  return [
    { key: "insurance", label: "Insurance", icon: ShieldCheck, date: insurance.validTill || undefined, detail: insurance.provider || undefined, ...describe(insurance.validTill, "expiry", insuranceWindow) },
    vehicle.fuel === "Electric"
      ? { key: "puc", label: "PUC", icon: Leaf, detail: "Electric vehicles are exempt", tone: "exempt", status: "Not required" }
      : { key: "puc", label: "PUC", icon: Leaf, date: puc?.validTill || undefined, detail: puc?.centre || undefined, ...describe(puc?.validTill, "expiry") },
    { key: "registration", label: "Registration", icon: FileBadge, date: registration.validTill || undefined, detail: registration.rto || undefined, ...describe(registration.validTill, "expiry") },
    { key: "service", label: "Next service", icon: CalendarCheck, date: service.nextServiceOn || undefined, detail: service.workshop || undefined, ...describe(service.nextServiceOn, "service") },
  ];
}

export function needsAttention(renewal: Renewal) {
  return renewal.tone !== "exempt" && renewal.tone !== "missing" && needsRenewal(renewal.tone);
}

export function isMissingPaper(renewal: Renewal) {
  return renewal.tone === "missing" && renewal.key !== "service";
}

export const renewalToneStyles: Record<RenewalTone, { dot: string; text: string }> = {
  expired: { dot: "bg-destructive", text: "text-destructive" },
  urgent: { dot: "bg-urgent", text: "text-urgent" },
  soon: { dot: "bg-warning", text: "text-warning" },
  upcoming: { dot: "bg-info", text: "text-info" },
  valid: { dot: "bg-success", text: "text-muted-foreground" },
  exempt: { dot: "bg-muted-foreground/40", text: "text-muted-foreground" },
  missing: { dot: "bg-muted-foreground/40", text: "text-muted-foreground" },
};

export function formatKm(km: number) {
  return `${formatNumber(km)} km`;
}

export function rtoCodeFromPlate(plate: string) {
  const match = /^([A-Z]{2})(\d{2}|\d(?=[A-Z]))/.exec(plate.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  return match ? `${match[1]}-${match[2].padStart(2, "0")}` : undefined;
}

export type VehiclePaper = { paper: VehicleDocument; vehicleId: string; vehicle: string };

export function vehiclePapers(vehicles: Vehicle[], query: string): VehiclePaper[] {
  const needle = query.trim().toLowerCase();
  return vehicles.flatMap((vehicle) =>
    (vehicle.documents ?? [])
      .filter(
        (paper) =>
          !needle ||
          [paper.title, documentKinds[paper.kind].label, vehicleName(vehicle), vehicle.registrationNumber].some((text) =>
            text?.toLowerCase().includes(needle)
          )
      )
      .map((paper) => ({ paper, vehicleId: vehicle.id, vehicle: vehicleName(vehicle) }))
  );
}

export function vehiclePaperDocument(vehicle: Vehicle, paper: VehicleDocument): VaultDocument {
  const facts = [
    { id: "vehicle", label: "Vehicle", value: vehicleName(vehicle) },
    { id: "registration", label: "Registration number", value: vehicle.registrationNumber },
  ];
  return {
    id: paper.id,
    type: "custom",
    customTypeLabel: documentKinds[paper.kind].label,
    title: paper.title,
    holder: "",
    number: "",
    issuer: "",
    values: {},
    customFields: facts.filter((fact) => fact.value),
    expiresOn: documentExpiry(vehicle, paper),
    files: [paper.file],
    updatedAt: paper.addedOn,
  };
}

export function withRenewal(vehicle: Vehicle, key: Renewal["key"], date: string, policyNumber = ""): Vehicle {
  if (key === "insurance") return { ...vehicle, insurance: { ...vehicle.insurance, validTill: date, policyNumber } };
  if (key === "registration") return { ...vehicle, registration: { ...vehicle.registration, validTill: date } };
  if (key === "service") return { ...vehicle, service: { ...vehicle.service, nextServiceOn: date } };
  return { ...vehicle, puc: { certificateNumber: "", centre: "", ...vehicle.puc, validTill: date } };
}

export function urgentRenewal(renewals: Renewal[]) {
  return renewals.filter((renewal) => renewal.date && needsAttention(renewal)).sort((a, b) => a.date!.localeCompare(b.date!))[0];
}

export type LicenceCover = { tone: "good" | "warning" | "neutral"; text: string };

export function licenceCover(licence: { classes?: string; expired: boolean } | undefined, vehicleClass: string): LicenceCover {
  if (!licence) return { tone: "neutral", text: "No driving licence saved in Documents" };
  if (!licence.classes?.trim()) return { tone: "neutral", text: "Vehicle classes not added to your driving licence" };
  if (!licenceCovers(licence.classes, vehicleClass)) return { tone: "warning", text: `Your driving licence doesn't list ${vehicleClass}` };
  if (licence.expired) return { tone: "warning", text: `Your driving licence lists ${vehicleClass}, but it has expired` };
  return { tone: "good", text: `Your driving licence covers ${vehicleClass}` };
}

export function licenceCovers(classes: string | undefined, vehicleClass: string) {
  return (classes ?? "")
    .toUpperCase()
    .split(/[\s,/]+/)
    .includes(vehicleClass.toUpperCase());
}

export function vehicleName(vehicle: Pick<Vehicle, "nickname" | "make" | "model">) {
  return vehicle.nickname || `${vehicle.make} ${vehicle.model}`.trim() || "Untitled vehicle";
}

export const NCB_SLABS = ["0", "20", "25", "35", "45", "50"] as const;

export function parseNcb(value: string | undefined) {
  const match = /^\s*(\d{1,2})\s*%?\s*$/.exec(value ?? "");
  return match ? String(Number(match[1])) : undefined;
}

export function formatNcb(slab: string) {
  return `${slab}%`;
}

export function validateModelYear(value: string, { currentYear = new Date().getFullYear() }: { currentYear?: number } = {}) {
  if (isBlank(value)) return null;
  const year = value.trim();
  if (!/^\d{4}$/.test(year)) return "Enter a 4-digit year, like 2021";
  if (Number(year) < 1900) return "That year looks too far in the past";
  return Number(year) > currentYear + 1 ? `The model year can't be after ${currentYear + 1}` : null;
}

export function formatMoneyText(value: string) {
  const amount = parseMoney(value);
  return amount === undefined ? value.trim() : `₹${formatMoneyInput(String(amount))}`;
}

export function moneyTextToInput(value: string | undefined) {
  if (!value) return "";
  const amount = parseMoney(value);
  return amount === undefined ? value : moneyToInput(amount);
}

export type VehicleFormSection = "main" | "basics" | "registration" | "insurance" | "puc" | "service" | "custom";

export const vehicleFieldSections = {
  make: "main",
  model: "main",
  registrationNumber: "main",
  chassisNumber: "registration",
  engineNumber: "registration",
  owner: "registration",
  policyNumber: "insurance",
  registrationValidTill: "main",
  insuranceValidTill: "main",
  pucValidTill: "main",
  nickname: "basics",
  variant: "basics",
  year: "basics",
  colour: "basics",
  rto: "registration",
  registeredOn: "registration",
  serial: "registration",
  purchasedOn: "registration",
  dealer: "registration",
  financer: "registration",
  insuranceProvider: "insurance",
  plan: "insurance",
  ncb: "insurance",
  idv: "insurance",
  premium: "insurance",
  pucNumber: "puc",
  pucCentre: "puc",
  odometerKm: "service",
  lastServiceOn: "service",
  nextServiceOn: "service",
  workshop: "service",
} as const satisfies Record<string, VehicleFormSection>;

export type VehicleFieldName = keyof typeof vehicleFieldSections;

export const vehicleFieldOrder = Object.keys(vehicleFieldSections) as VehicleFieldName[];

export type VehicleFormValues = Record<VehicleFieldName, string> & { specs: Record<string, string> };

export const vehicleTextLimits: Partial<Record<VehicleFieldName, number>> = {
  make: 40,
  model: 40,
  nickname: 40,
  variant: 60,
  colour: 40,
  rto: 80,
  owner: 80,
  serial: 40,
  dealer: 80,
  financer: 120,
  insuranceProvider: 80,
  plan: 80,
  pucCentre: 80,
  workshop: 80,
};

export const SPEC_MAX = 40;
export const POLICY_NUMBER_MAX = 40;
export const PUC_NUMBER_MAX = 30;

export function vehicleFormValues(vehicle?: Vehicle): VehicleFormValues {
  return {
    make: vehicle?.make ?? "",
    model: vehicle?.model ?? "",
    registrationNumber: vehicle?.registrationNumber ?? "",
    insuranceValidTill: vehicle?.insurance.validTill ?? "",
    pucValidTill: vehicle?.puc?.validTill ?? "",
    nickname: vehicle?.nickname ?? "",
    variant: vehicle?.variant ?? "",
    year: vehicle?.year ? String(vehicle.year) : "",
    colour: vehicle?.colour ?? "",
    rto: vehicle?.registration.rto ?? "",
    registeredOn: vehicle?.registration.registeredOn ?? "",
    registrationValidTill: vehicle?.registration.validTill ?? "",
    chassisNumber: vehicle?.registration.chassisNumber ?? "",
    engineNumber: vehicle?.registration.engineNumber ?? "",
    owner: vehicle?.ownership.owner ?? "",
    serial: vehicle?.ownership.serial ?? "",
    purchasedOn: vehicle?.ownership.purchasedOn ?? "",
    dealer: vehicle?.ownership.dealer ?? "",
    financer: vehicle?.ownership.financer ?? "",
    insuranceProvider: vehicle?.insurance.provider ?? "",
    policyNumber: vehicle?.insurance.policyNumber ?? "",
    plan: vehicle?.insurance.plan ?? "",
    ncb: parseNcb(vehicle?.insurance.ncb) ?? vehicle?.insurance.ncb ?? "",
    idv: moneyTextToInput(vehicle?.insurance.idv),
    premium: moneyTextToInput(vehicle?.insurance.premium),
    pucNumber: vehicle?.puc?.certificateNumber ?? "",
    pucCentre: vehicle?.puc?.centre ?? "",
    odometerKm: vehicle?.service.odometerKm !== undefined ? formatNumber(vehicle.service.odometerKm) : "",
    lastServiceOn: vehicle?.service.lastServiceOn ?? "",
    nextServiceOn: vehicle?.service.nextServiceOn ?? "",
    workshop: vehicle?.service.workshop ?? "",
    specs: { ...(vehicle?.specs ?? {}) },
  };
}

export type VehicleFormErrors = Partial<Record<VehicleFieldName | `spec.${string}`, string>>;

type ValidateVehicleOptions = { original?: VehicleFormValues; electric?: boolean; today?: string; specKeys?: string[] };

const codeLike = /^[A-Z0-9][A-Z0-9/.\- ]*$/i;

function validateCode(value: string, max: number, noun: string) {
  const code = value.trim();
  if (!codeLike.test(code)) return `${noun} have letters, digits, / and - only`;
  return code.length > max ? `${noun} are up to ${max} characters` : null;
}

export function validateVehicleForm(
  values: VehicleFormValues,
  { original, electric = false, today = todayIso(), specKeys = [] }: ValidateVehicleOptions = {}
) {
  const errors: VehicleFormErrors = {};
  const currentYear = Number(today.slice(0, 4));
  const changed = (key: VehicleFieldName) => !original || values[key].trim() !== original[key].trim();
  const set = (key: VehicleFieldName, error: string | null) => {
    if (error && !errors[key]) errors[key] = error;
  };

  if (isBlank(values.make)) set("make", "Enter the make, like Hyundai");
  if (isBlank(values.model)) set("model", "Enter the model, like Creta");
  for (const [key, max] of Object.entries(vehicleTextLimits) as [VehicleFieldName, number][]) set(key, validateLength(values[key], max));

  if (changed("registrationNumber") || isBlank(values.registrationNumber)) {
    set("registrationNumber", validateRegistration(values.registrationNumber, { required: true, currentYear }));
  }
  if (changed("chassisNumber")) set("chassisNumber", validateChassisNumber(values.chassisNumber));
  if (changed("engineNumber")) set("engineNumber", validateEngineNumber(values.engineNumber));
  set("year", validateModelYear(values.year, { currentYear }));

  if (changed("policyNumber") && !isBlank(values.policyNumber)) {
    set("policyNumber", validateCode(values.policyNumber, POLICY_NUMBER_MAX, "Policy numbers"));
  }
  if (!electric && changed("pucNumber") && !isBlank(values.pucNumber)) {
    set("pucNumber", validateCode(values.pucNumber, PUC_NUMBER_MAX, "Certificate numbers"));
  }

  if (changed("idv")) set("idv", validateMoney(values.idv));
  if (changed("premium")) set("premium", validateMoney(values.premium));
  const idv = parseMoney(values.idv);
  const premium = parseMoney(values.premium);
  if (idv !== undefined && premium !== undefined && premium > idv) set("premium", "The premium can't be more than the IDV");
  if (!isBlank(values.ncb) && changed("ncb") && !(NCB_SLABS as readonly string[]).includes(values.ncb)) {
    set("ncb", "Choose a no-claim bonus slab");
  }

  set("odometerKm", validateOdometer(values.odometerKm));

  set("insuranceValidTill", validateDate(values.insuranceValidTill, { label: "insurance expiry date", today }));
  if (!electric) set("pucValidTill", validateDate(values.pucValidTill, { label: "PUC expiry date", today }));
  set("registeredOn", validateDate(values.registeredOn, { label: "registration date", notInFuture: true, today }));
  set("purchasedOn", validateDate(values.purchasedOn, { label: "purchase date", notInFuture: true, today }));
  set("registrationValidTill", validateDate(values.registrationValidTill, { label: "RC expiry date", today }));
  set("lastServiceOn", validateDate(values.lastServiceOn, { label: "last service date", notInFuture: true, today }));
  set("nextServiceOn", validateDate(values.nextServiceOn, { label: "next service date", today }));

  if (!errors.registeredOn && !errors.registrationValidTill && values.registeredOn && values.registrationValidTill && values.registrationValidTill <= values.registeredOn) {
    set("registrationValidTill", "RC validity must end after the registration date");
  }
  if (!errors.lastServiceOn && !errors.nextServiceOn && values.lastServiceOn && values.nextServiceOn && values.nextServiceOn <= values.lastServiceOn) {
    set("nextServiceOn", "The next service must be after the last one");
  }
  if (!errors.year && !errors.registeredOn && values.year && values.registeredOn && Number(values.registeredOn.slice(0, 4)) < Number(values.year) - 1) {
    set("registeredOn", "The registration date is before the model year");
  }

  for (const key of specKeys) {
    const error = validateLength(values.specs[key] ?? "", SPEC_MAX);
    if (error) errors[`spec.${key}`] = error;
  }

  return errors;
}

export function normalizeVehicleCode(key: "registrationNumber" | "chassisNumber" | "engineNumber", value: string, original?: string) {
  if (original !== undefined && value.trim() === original.trim()) return original;
  if (key === "registrationNumber") return formatRegistration(value);
  if (key === "chassisNumber") return normalizeVin(value);
  return normalizeEngineNumber(value);
}

export type DocumentSlotKind = Exclude<VehicleDocumentKind, "other">;

export function documentSlots(vehicle: Pick<Vehicle, "fuel">): DocumentSlotKind[] {
  return vehicle.fuel === "Electric" ? ["rc", "insurance", "invoice", "service"] : ["rc", "insurance", "puc", "invoice", "service"];
}

export function kindHasExpiry(kind: VehicleDocumentKind) {
  return kind === "rc" || kind === "insurance" || kind === "puc" || kind === "other";
}

export function kindSyncsRenewal(kind: VehicleDocumentKind) {
  return kind === "rc" || kind === "insurance" || kind === "puc";
}

export function vehicleDateForKind(vehicle: Vehicle, kind: VehicleDocumentKind) {
  if (kind === "rc") return vehicle.registration.validTill || undefined;
  if (kind === "insurance") return vehicle.insurance.validTill || undefined;
  if (kind === "puc") return vehicle.fuel === "Electric" ? undefined : vehicle.puc?.validTill || undefined;
  return undefined;
}

export function documentExpiry(vehicle: Vehicle, document: Pick<VehicleDocument, "kind" | "expiresOn">) {
  if (!kindHasExpiry(document.kind)) return undefined;
  const vehicleDate = vehicleDateForKind(vehicle, document.kind);
  if (!document.expiresOn || !vehicleDate) return document.expiresOn || vehicleDate;
  return vehicleDate > document.expiresOn ? vehicleDate : document.expiresOn;
}

export function withKindExpiry(vehicle: Vehicle, kind: VehicleDocumentKind, date: string | undefined): Vehicle {
  const current = vehicleDateForKind(vehicle, kind);
  if (!date || (current && current >= date)) return vehicle;
  if (kind === "rc") return { ...vehicle, registration: { ...vehicle.registration, validTill: date } };
  if (kind === "insurance") return { ...vehicle, insurance: { ...vehicle.insurance, validTill: date } };
  if (kind === "puc" && vehicle.fuel !== "Electric") {
    return { ...vehicle, puc: { certificateNumber: "", centre: "", ...vehicle.puc, validTill: date } };
  }
  return vehicle;
}

const kindPatterns: [VehicleDocumentKind, RegExp][] = [
  ["puc", /\bpuc\b|pollution|emission/i],
  ["insurance", /insur|\bpolicy\b/i],
  ["rc", /\brc\b|registration|smart ?card/i],
  ["invoice", /invoice|\bbill\b|receipt|purchase/i],
  ["service", /service|job ?card|repair|maintenance/i],
];

export function guessDocumentKind(fileName: string): VehicleDocumentKind {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ");
  return kindPatterns.find(([, pattern]) => pattern.test(name))?.[0] ?? "other";
}
