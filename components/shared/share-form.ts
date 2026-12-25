import type { DocumentFile, VaultDocument } from "@/lib/types";
import { validateLength } from "@/lib/validation";
import {
  SHARE_MAX_DOCUMENTS,
  SHARE_MAX_EXPIRY_MS,
  SHARE_MAX_FILES,
  SHARE_MAX_VIEWS,
  SHARE_MIN_EXPIRY_MS,
  SHARE_PASSWORD_MAX_LENGTH,
  SHARE_PASSWORD_MIN_LENGTH,
} from "@/lib/sharing/constants";
import { attachmentRefOf } from "@/components/shared/share-attachments";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const SHARE_RECIPIENT_MAX = 80;

export type ExpiryPresetId = "1h" | "24h" | "7d" | "30d" | "custom";

export const EXPIRY_PRESETS: { value: ExpiryPresetId; label: string; hours: number }[] = [
  { value: "1h", label: "1 hour", hours: 1 },
  { value: "24h", label: "1 day", hours: 24 },
  { value: "7d", label: "1 week", hours: 168 },
  { value: "30d", label: "30 days", hours: 720 },
  { value: "custom", label: "Custom…", hours: 0 },
];

export type ShareFormValues = {
  preset: ExpiryPresetId;
  customDate: string;
  recipient: string;
  password: string;
  maxViews: string;
  fileIds: string[];
};

export type ShareFormField = "customDate" | "recipient" | "password" | "maxViews" | "files";

export type ShareFormErrors = Partial<Record<ShareFormField, string>>;

export const FIELD_ORDER: ShareFormField[] = ["files", "customDate", "recipient", "password", "maxViews"];

export function customExpiry(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d, 23, 59, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

export function expiryIssue(date: Date | null, now: number): string | null {
  if (!date) return "Choose a date.";
  const delta = date.getTime() - now;
  if (delta < SHARE_MIN_EXPIRY_MS || delta > SHARE_MAX_EXPIRY_MS) return "Choose a date between 1 hour and 90 days from now.";
  return null;
}

export function passwordIssue(value: string): string | null {
  if (value === "") return null;
  if (value.trim() === "") return "A password can't be only spaces.";
  const length = [...value].length;
  if (length < SHARE_PASSWORD_MIN_LENGTH) return `Use at least ${SHARE_PASSWORD_MIN_LENGTH} characters.`;
  if (value.length > SHARE_PASSWORD_MAX_LENGTH) return `Use at most ${SHARE_PASSWORD_MAX_LENGTH} characters.`;
  return null;
}

export function sanitizeViewLimit(value: string) {
  return value.replace(/\D/g, "").slice(0, 4);
}

export function maxViewsIssue(value: string): string | null {
  if (value.trim() === "") return null;
  if (!/^\d+$/.test(value.trim())) return `Enter a whole number from 1 to ${SHARE_MAX_VIEWS}.`;
  const parsed = Number(value);
  if (parsed < 1 || parsed > SHARE_MAX_VIEWS) return `Enter a whole number from 1 to ${SHARE_MAX_VIEWS}.`;
  return null;
}

export function parseMaxViews(value: string): number | null {
  return value.trim() === "" || maxViewsIssue(value) ? null : Number(value.trim());
}

export function recipientIssue(value: string): string | null {
  return validateLength(value, SHARE_RECIPIENT_MAX, { label: "a name" });
}

export function resolveExpiry(values: Pick<ShareFormValues, "preset" | "customDate">, now: number): Date | null {
  if (values.preset === "custom") return customExpiry(values.customDate);
  const preset = EXPIRY_PRESETS.find((item) => item.value === values.preset) ?? EXPIRY_PRESETS[1];
  return new Date(now + preset.hours * HOUR_MS);
}

export function isShareableFile(file: DocumentFile) {
  return attachmentRefOf(file) !== null;
}

export function defaultFileIds(documents: VaultDocument[]) {
  return documents.flatMap((doc) => doc.files.filter(isShareableFile).map((file) => file.id));
}

export function documentCountIssue(count: number): string | null {
  return count > SHARE_MAX_DOCUMENTS ? `Choose up to ${SHARE_MAX_DOCUMENTS} documents for one link. You picked ${count}.` : null;
}

export function validateShareForm(values: ShareFormValues, now: number): ShareFormErrors {
  const errors: ShareFormErrors = {};
  if (values.fileIds.length > SHARE_MAX_FILES) errors.files = `Choose up to ${SHARE_MAX_FILES} files for one link.`;
  if (values.preset === "custom") {
    const issue = expiryIssue(customExpiry(values.customDate), now);
    if (issue) errors.customDate = issue;
  }
  const recipient = recipientIssue(values.recipient);
  if (recipient) errors.recipient = recipient;
  const password = passwordIssue(values.password);
  if (password) errors.password = password;
  const maxViews = maxViewsIssue(values.maxViews);
  if (maxViews) errors.maxViews = maxViews;
  return errors;
}

export function firstInvalidField(errors: ShareFormErrors): ShareFormField | null {
  return FIELD_ORDER.find((field) => errors[field]) ?? null;
}
