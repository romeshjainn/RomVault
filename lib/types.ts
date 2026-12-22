import type { LucideIcon } from "lucide-react";
import type { Envelope } from "@/lib/crypto/types";
import type { AttachmentMime } from "@/lib/files/sniff";

export type SettingsSectionMeta = {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  tint: string;
  group: string;
};

export type Profile = {
  name: string;
  emailId: string;
  phoneId: string;
  altPhoneId?: string;
  cibilScore?: number;
  cibilUpdatedOn?: string;
  dateOfBirth: string;
  city: string;
  country: string;
  vaultId: string;
  memberSince: string;
  avatar?: DocumentFile;
};

export type StorageUsage = {
  usedMb: number;
  totalMb: number;
  items: number;
  files: number;
};

export type Credit = {
  name: string;
  role: string;
};

export type AppInfo = {
  name: string;
  version: string;
  build: string;
  releasedOn: string;
  credits: Credit[];
};

export type LinkableCollection =
  | "documents"
  | "vehicles"
  | "bankAccounts"
  | "debitCards"
  | "creditCards"
  | "credentials"
  | "contacts"
  | "notes";

export type ItemRef = { collection: LinkableCollection; id: string };

export type DocumentTypeId =
  | "aadhaar"
  | "pan"
  | "passport"
  | "driving-license"
  | "voter-id"
  | "certificate"
  | "marksheet"
  | "medical"
  | "insurance"
  | "custom";

export type DocumentFieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  type?: "text" | "date" | "tel" | "select";
  options?: string[];
  inputMode?: "numeric" | "text";
  mono?: boolean;
  half?: boolean;
};

export type CustomField = {
  id: string;
  label: string;
  value: string;
};

export type DocumentFile = {
  id: string;
  name: string;
  kind: "pdf" | "image";
  sizeKb: number;
  pages?: number;
  mime?: AttachmentMime;
  sizeBytes?: number;
  derivedFrom?: string[];
  sha256?: string;
  wrappedKey?: Envelope;
};

export type ShareLink = {
  id: string;
  url: string;
  createdAt: string;
  expiresAt: string;
  allowDownload: boolean;
  views: number;
  recipient?: string;
};

export type VaultDocument = {
  id: string;
  type: DocumentTypeId;
  title: string;
  holder: string;
  number: string;
  issuer: string;
  issuedOn?: string;
  expiresOn?: string;
  values: Record<string, string>;
  customFields: CustomField[];
  files: DocumentFile[];
  updatedAt: string;
  tags?: string[];
  customTypeLabel?: string;
  set?: string;
  reminderDays?: number;
  favorite?: boolean;
  pinnedAt?: string;
  links?: ItemRef[];
};

export type VehicleType = "car" | "motorcycle" | "scooter";

export type FuelType = "Petrol" | "Diesel" | "Electric" | "CNG" | "Hybrid";

export type VehicleTone = "blue" | "amber" | "teal" | "violet";

export type VehicleDocumentKind = "rc" | "insurance" | "puc" | "invoice" | "service" | "other";

export type VehicleDocument = {
  id: string;
  kind: VehicleDocumentKind;
  title: string;
  file: DocumentFile;
  addedOn: string;
  expiresOn?: string;
};

export type Vehicle = {
  id: string;
  type: VehicleType;
  tone: VehicleTone;
  nickname: string;
  make: string;
  model: string;
  variant: string;
  year?: number;
  fuel: FuelType;
  colour: string;
  registrationNumber: string;
  specs: Record<string, string>;
  registration: {
    rto: string;
    registeredOn: string;
    validTill: string;
    chassisNumber: string;
    engineNumber: string;
    vehicleClass: string;
  };
  ownership: {
    owner: string;
    serial: string;
    purchasedOn: string;
    dealer: string;
    financer?: string;
  };
  insurance: {
    provider: string;
    policyNumber: string;
    plan: string;
    idv: string;
    premium: string;
    ncb: string;
    validTill: string;
  };
  puc?: {
    certificateNumber: string;
    centre: string;
    validTill: string;
  };
  service: {
    odometerKm?: number;
    lastServiceOn: string;
    nextServiceOn: string;
    workshop: string;
  };
  customFields: CustomField[];
  documents: VehicleDocument[];
  updatedAt: string;
  links?: ItemRef[];
};

export type ShareStatus = "active" | "expired" | "revoked";

export type ShareActivity = {
  id: string;
  linkId: string;
  action: "created" | "viewed" | "downloaded";
  device?: string;
  location?: string;
  at: string;
};

export type Share = {
  id: string;
  link: ShareLink;
  documentIds: string[];
  fileIds?: string[];
  status: ShareStatus;
  endedAt?: string;
  activity: ShareActivity[];
};

export type BalanceChange = { from: number; to: number; at: string };

export type BalanceTracking = {
  balanceUpdatedOn?: string;
  balanceHistory?: BalanceChange[];
};

export type BankId =
  | "hdfc"
  | "sbi"
  | "icici"
  | "axis"
  | "kotak"
  | "au"
  | "yes"
  | "indusind"
  | "idfc"
  | "pnb"
  | "bob"
  | "canara"
  | "union"
  | "federal"
  | "idbi"
  | "other";

export type BankAccountType = "Savings" | "Salary" | "Current" | "NRE" | "NRO";

export type BankAccount = BalanceTracking & {
  id: string;
  bank: BankId;
  bankName: string;
  nickname: string;
  type: BankAccountType;
  holder: string;
  jointHolder?: string;
  accountNumber: string;
  ifsc: string;
  micr?: string;
  swift?: string;
  branch: string;
  branchAddress?: string;
  customerId?: string;
  upiId?: string;
  nominee?: string;
  openedOn?: string;
  balance?: number;
  primary?: boolean;
  mobileId?: string;
  emailId?: string;
  customFields: CustomField[];
  links?: ItemRef[];
};

export type CardNetwork = "visa" | "mastercard" | "rupay" | "amex" | "diners" | "discover" | "jcb" | "unionpay";

export type CardControls = {
  online?: boolean;
  pos?: boolean;
  atm?: boolean;
  onlineCash?: boolean;
  international?: boolean;
};

export type CardLimits = {
  atmLimit?: number;
  posLimit?: number;
  onlineLimit?: number;
  contactlessLimit?: number;
  internationalLimit?: number;
  upiLimit?: number;
};

export type DebitCard = CardLimits & {
  controls?: CardControls;
  id: string;
  accountId: string;
  nickname: string;
  number: string;
  expiry: string;
  cvv?: string;
  pin?: string;
  network: CardNetwork;
  tier: string;
  contactless: boolean;
  customFields: CustomField[];
  links?: ItemRef[];
};

export type CredentialCategory = "social" | "banking" | "work" | "shopping" | "email" | "custom";

export type PasswordCheck = { weak: boolean; feedback: string | null; reuseKey: string };

export type Credential = {
  id: string;
  name: string;
  url: string;
  username: string;
  contactId?: string;
  emailContactIds?: string[];
  phoneContactId?: string | null;
  recoveryContactId?: string;
  recoveryContactIds?: string[];
  twoFactor?: boolean;
  twoFactorMethod?: "contact" | "app";
  twoFactorContactId?: string;
  password: string;
  passwordCheck?: PasswordCheck;
  category: CredentialCategory;
  favorite: boolean;
  notes?: string;
  customFields: CustomField[];
  createdAt: string;
  updatedAt: string;
  passwordChangedAt: string;
  lastUsedAt?: string;
  links?: ItemRef[];
};

export type CardStatement = {
  id: string;
  statementDate: string;
  dueDate: string;
  amount: number;
  paidOn?: string;
  paidFromAccountId?: string;
};

export type CreditCard = BalanceTracking & CardLimits & {
  controls?: CardControls;
  id: string;
  nickname: string;
  bank: BankId;
  bankName: string;
  holder: string;
  number: string;
  expiry: string;
  cvv?: string;
  pin?: string;
  network?: CardNetwork;
  tier: string;
  contactless: boolean;
  creditLimit: number;
  outstanding: number;
  availableCredit?: number;
  minimumDue: number;
  statementDay?: number;
  dueDay?: number;
  statements?: CardStatement[];
  autopay: boolean;
  autopayAccountId?: string;
  rewards?: string;
  annualFee?: number;
  notes?: string;
  customFields: CustomField[];
  links?: ItemRef[];
};

export type HoldingKind = "wallet" | "cash" | "mutual-fund" | "stock" | "pf";

export type Holding = BalanceTracking & {
  id: string;
  kind: HoldingKind;
  name: string;
  amount: number;
  invested?: number;
  pf?: { uan?: string; employer?: string };
};

export type MoneyCollection = "bankAccounts" | "creditCards" | "holdings";

export type TransactionSource = "sms" | "manual" | "edit";

export type TransactionMode = "set" | "spent" | "paid" | "move";

export type TransactionKind = "balance" | "salary" | "pf-contribution" | "pf-adjustment" | "lend" | "borrow" | "repay" | "transfer";

export type Transaction = {
  id: string;
  source: TransactionSource;
  target: { collection: MoneyCollection; id: string };
  title: string;
  at: string;
  device: "web" | "android";
  from?: number;
  to?: number;
  mode?: TransactionMode;
  delta?: number;
  undo?: boolean;
  syncedAt?: string;
  direction?: "debit" | "credit";
  amount?: number;
  counterparty?: string;
  reference?: string;
  kind?: TransactionKind;
  idempotencyKey?: string;
  pf?: { employee: number; employer?: number };
  links?: { debtId?: string; reminderId?: string };
};

export type NoteType = "note" | "link";

export type ChecklistItem = { id: string; text: string; done: boolean };

export type NoteItem = {
  id: string;
  type: NoteType;
  title: string;
  content?: string;
  url?: string;
  siteName?: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
  favorite?: boolean;
  checklist?: ChecklistItem[];
  category?: string;
  links?: ItemRef[];
};

export type ReminderRepeat = "monthly" | "yearly";

export type SalaryConfig = {
  amount: number;
  accountId: string;
  pf?: { employee: number; employer?: number; holdingId: string };
  alertDays?: number[];
};

export type Reminder = {
  id: string;
  title: string;
  date: string;
  birthday?: string;
  time?: string;
  note?: string;
  files: DocumentFile[];
  urls: string[];
  notify: boolean;
  bill?: { amount?: number };
  repeat?: { every: ReminderRepeat; day: number };
  alertDays?: number[];
  completedAt?: string;
  salary?: SalaryConfig;
  recharge?: { provider?: string; number?: string; validUntil: string; remindOn?: string };
  debtId?: string;
  links?: ItemRef[];
  history?: { paidOn: string; dueOn: string; amount?: number }[];
  createdAt: string;
  updatedAt: string;
};

export type DebtDirection = "i-owe" | "owed-to-me";

export type Debt = {
  id: string;
  direction: DebtDirection;
  counterparty: string;
  amount: number;
  dueDate?: string;
  settledAt?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
};

export type ContactKind = "email" | "phone";

export type Contact = {
  id: string;
  kind: ContactKind;
  value: string;
  label: string;
  primary?: boolean;
  note?: string;
  addedOn: string;
  links?: ItemRef[];
};

export type CardReminderSettings = {
  enabled: boolean;
  days: number[];
  hour: number;
};

export type MoneyCountable = "bank" | "wallets" | "cash" | "investments";

export type OwedEntry = {
  id: string;
  name: string;
  amount: number;
};

export type MoneyCategoryId = "bank-accounts" | "credit-cards" | "debit-cards" | "wallets" | "pf-investments" | "money-owed";

export type Preferences = {
  maskByDefault: boolean;
  moneyExcluded?: MoneyCountable[];
  moneyOwed?: OwedEntry[];
  cardReminders?: CardReminderSettings;
  pinnedModules?: string[];
  moneyOrder?: MoneyCategoryId[];
  lastBackupAt?: string;
  setupDismissed?: boolean;
  migrationsApplied?: { id: string; appliedAt: string }[];
};
