import type { VaultState } from "@/lib/vault-store";
import { getDocumentType } from "@/lib/document-types";
import { maskNumber } from "@/lib/format";
import { factText, type PersonalDetails, type PersonalFactKey } from "@/lib/personal/details";

export type EssentialField = {
  id: string;
  label: string;
  value: string;
  sensitive: boolean;
  suggested: boolean;
};

export type EssentialGroup = { title: string; fields: EssentialField[] };

const ABOUT: [PersonalFactKey, string, boolean][] = [
  ["fullName", "Name", true],
  ["bloodGroup", "Blood group", true],
  ["dateOfBirth", "Date of birth", false],
  ["phone", "Mobile", false],
  ["altPhone", "Alternate phone", false],
  ["address", "Address", false],
];

const IDENTITY: [PersonalFactKey, string][] = [
  ["aadhaar", "Aadhaar"],
  ["pan", "PAN"],
  ["passport", "Passport"],
  ["drivingLicence", "Driving licence"],
  ["voterId", "Voter ID"],
];

const EMERGENCY = /\b(emergency|ice)\b/i;

export function essentialGroups(state: Pick<VaultState, "contacts" | "documents" | "vehicles">, details: PersonalDetails): EssentialGroup[] {
  const factField = (key: PersonalFactKey, label: string, sensitive: boolean, suggested: boolean): EssentialField[] => {
    const fact = details.facts[key]?.[0];
    return fact ? [{ id: `fact:${key}`, label, value: factText(fact), sensitive, suggested }] : [];
  };
  const own = new Set([details.facts.phone?.[0]?.contactId, details.facts.altPhone?.[0]?.contactId]);

  const groups: EssentialGroup[] = [
    { title: "About you", fields: ABOUT.flatMap(([key, label, suggested]) => factField(key, label, false, suggested)) },
    {
      title: "Contacts",
      fields: state.contacts
        .filter((contact) => contact.kind === "phone" && !own.has(contact.id))
        .map((contact) => ({
          id: `contact:${contact.id}`,
          label: contact.label || "Mobile",
          value: contact.value,
          sensitive: false,
          suggested: EMERGENCY.test(`${contact.label} ${contact.note ?? ""}`),
        })),
    },
    {
      title: "Insurance policies",
      fields: [
        ...state.documents
          .filter((doc) => doc.type === "insurance" && doc.number?.trim())
          .map((doc) => ({
            id: `document:${doc.id}`,
            label: [doc.title || getDocumentType(doc.type).label, doc.issuer].filter(Boolean).join(", "),
            value: doc.number.trim(),
            sensitive: true,
            suggested: true,
          })),
        ...state.vehicles
          .filter((vehicle) => vehicle.insurance?.policyNumber?.trim())
          .map((vehicle) => ({
            id: `policy:${vehicle.id}`,
            label: [vehicle.nickname || `${vehicle.make} ${vehicle.model}`.trim(), vehicle.insurance.provider].filter(Boolean).join(", "),
            value: vehicle.insurance.policyNumber.trim(),
            sensitive: true,
            suggested: true,
          })),
      ],
    },
    {
      title: "Vehicles",
      fields: state.vehicles
        .filter((vehicle) => vehicle.registrationNumber?.trim())
        .map((vehicle) => ({
          id: `vehicle:${vehicle.id}`,
          label: vehicle.nickname || `${vehicle.make} ${vehicle.model}`.trim() || "Vehicle",
          value: vehicle.registrationNumber,
          sensitive: false,
          suggested: true,
        })),
    },
    { title: "ID numbers", fields: IDENTITY.flatMap(([key, label]) => factField(key, label, true, false)) },
  ];
  return groups.filter((group) => group.fields.length > 0);
}

export function essentialText(field: EssentialField, full: boolean) {
  return field.sensitive && !full ? maskNumber(field.value) : field.value;
}
