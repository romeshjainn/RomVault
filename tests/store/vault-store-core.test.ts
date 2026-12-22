import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptJson } from "@/lib/crypto/aead";
import { itemAad } from "@/lib/crypto/aad";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { Envelope } from "@/lib/crypto/types";
import type { BankAccount, Contact, Credential, CreditCard, DebitCard, Share, VaultDocument } from "@/lib/types";
import { createVaultStore, UNDO_EXPIRED, vaultIdFor, type VaultStore } from "@/lib/vault-store-core";
import { createFakeEngine, createFakeServices, encryptedRow, remoteRow, USER_ID, type FakeEngine } from "./fake-engine";

const account = (id: string, extra: Partial<BankAccount> = {}): BankAccount => ({
  id,
  bank: "hdfc",
  bankName: "HDFC Bank",
  nickname: "Salary",
  type: "Savings",
  holder: "Test Holder",
  accountNumber: "50100012345678",
  ifsc: "HDFC0000001",
  branch: "Main",
  customFields: [],
  ...extra,
});

const debitCard = (id: string, accountId: string): DebitCard => ({
  id,
  accountId,
  nickname: "",
  number: "4111111111111111",
  expiry: "12/29",
  network: "visa",
  tier: "Platinum",
  contactless: true,
  customFields: [],
});

const creditCard = (id: string, autopayAccountId?: string): CreditCard => ({
  id,
  nickname: "Rewards",
  bank: "hdfc",
  bankName: "HDFC Bank",
  holder: "Test Holder",
  number: "5500000000000004",
  expiry: "10/30",
  network: "mastercard",
  tier: "Regalia",
  contactless: true,
  creditLimit: 100000,
  outstanding: 0,
  minimumDue: 0,
  statementDay: 5,
  dueDay: 25,
  autopay: Boolean(autopayAccountId),
  autopayAccountId,
  customFields: [],
});

const FILE_ID = "0f1e2d3c-4b5a-4968-8776-655443322110";

const documentWithFile = (id: string): VaultDocument => ({
  id,
  type: "passport",
  title: "Passport",
  holder: "Test Holder",
  number: "Z1234567",
  issuer: "MEA",
  values: {},
  customFields: [],
  files: [
    {
      id: "0f1e2d3c-4b5a-4968-8776-655443322110",
      name: "passport.pdf",
      kind: "pdf",
      sizeKb: 120,
      sizeBytes: 122880,
      sha256: "a".repeat(64),
      wrappedKey: { v: 1, iv: "aaaaaaaaaaaaaaaa", ct: "bbbbbbbbbbbbbbbbbbbbbb" },
    },
  ],
  updatedAt: "2026-11-01T10:00:00.000Z",
});

const credential = (id: string, contactId?: string): Credential => ({
  id,
  name: "Mail",
  url: "https://mail.example",
  username: "me",
  contactId,
  password: "correct horse battery staple",
  category: "email",
  favorite: false,
  customFields: [],
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  passwordChangedAt: "2026-11-01T10:00:00.000Z",
});

const contact = (id: string): Contact => ({ id, kind: "email", value: "me@example.com", label: "Personal", addedOn: "2026-11-01" });

let store: VaultStore | null = null;

afterEach(async () => {
  await store?.dispose();
  store = null;
  vi.useRealTimers();
});

async function setup(rows: Awaited<ReturnType<typeof encryptedRow>>[] = [], options: { finalizeDelayMs?: number; key?: CryptoKey; now?: () => Date } = {}) {
  const key = options.key ?? (await generateVaultKey());
  const engine = createFakeEngine(rows);
  const services = createFakeServices();
  store = createVaultStore({
    userId: USER_ID,
    vaultKey: key,
    engine,
    services,
    finalizeDelayMs: options.finalizeDelayMs ?? 0,
    now: options.now,
  });
  return { key, engine, services, store };
}

async function decryptChange(key: CryptoKey, engine: FakeEngine, index: number) {
  const change = engine.enqueued[index];
  expect(change.envelope).not.toBeNull();
  return decryptJson<{ v: number; data: Record<string, unknown>; createdAt: string; accessedAt?: string }>(
    key,
    change.envelope as Envelope,
    itemAad(USER_ID, change.collection, change.id)
  );
}

describe("vault store hydration", () => {
  it("decrypts local rows and pulled rows, then becomes ready", async () => {
    const key = await generateVaultKey();
    const local = await encryptedRow(key, "bankAccounts", account("acc-1"), { createdAt: "2026-10-01T00:00:00.000Z" });
    const { engine, store } = await setup([local], { key });
    engine.pullOnSync = [await encryptedRow(key, "bankAccounts", account("acc-2"), { createdAt: "2026-11-01T00:00:00.000Z" })];

    expect(store.getSnapshot().phase).toBe("loading");
    await store.hydrate();

    const snapshot = store.getSnapshot();
    expect(snapshot.phase).toBe("ready");
    expect(snapshot.state.bankAccounts.map((a) => a.id)).toEqual(["acc-2", "acc-1"]);
    expect(engine.started).toBe(true);
  });

  it("keeps the same state and meta when only the sync status changes", async () => {
    const key = await generateVaultKey();
    const { store } = await setup([await encryptedRow(key, "bankAccounts", account("acc-1"))], { key });
    await store.hydrate();
    const before = store.getSnapshot();
    await store.retry();
    const after = store.getSnapshot();
    expect(after).not.toBe(before);
    expect(after.state).toBe(before.state);
    expect(after.meta).toBe(before.meta);
    store.save("bankAccounts", { ...before.state.bankAccounts[0], nickname: "Changed" });
    expect(store.getSnapshot().state).not.toBe(before.state);
    expect(store.getSnapshot().meta["acc-1"]).not.toBe(before.meta["acc-1"]);
  });

  it("works with an empty vault and provides default profile and preferences", async () => {
    const { store } = await setup();
    await store.hydrate();
    const { state, phase } = store.getSnapshot();
    expect(phase).toBe("ready");
    expect(state.documents).toEqual([]);
    expect(state.contacts).toEqual([]);
    expect(state.preferences).toEqual({ maskByDefault: true });
    expect(state.profile.name).toBe("Romesh Jain");
    expect(state.profile.vaultId).toBe(vaultIdFor(USER_ID));
  });

  it("reports an error phase when the first sync fails without an offline mirror, and recovers on retry", async () => {
    const { engine, store } = await setup();
    engine.failNextSync = true;
    await store.hydrate();
    expect(store.getSnapshot().phase).toBe("error");
    expect(store.getSnapshot().sync.errorCode).toBe("network");

    await store.retry();
    expect(store.getSnapshot().phase).toBe("ready");
  });

  it("is ready from the offline mirror even when the network is down", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "notes", { id: "nt-1", title: "Offline" })], { key });
    engine.offlineReady = true;
    engine.failNextSync = true;
    await store.hydrate();
    expect(store.getSnapshot().phase).toBe("ready");
    expect(store.getSnapshot().state.notes).toHaveLength(1);
  });

  it("opens from the offline copy without asking the server for changes", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "notes", { id: "nt-1", title: "Saved" })], { key });
    engine.offlineReady = true;
    await store.hydrate();
    expect(engine.started).toBe(true);
    expect(engine.syncCalls).toBe(0);
    expect(store.getSnapshot().phase).toBe("ready");
    expect(store.getSnapshot().state.notes).toHaveLength(1);
  });

  it("skips rows that fail to decrypt and counts them", async () => {
    const key = await generateVaultKey();
    const otherKey = await generateVaultKey();
    const good = await encryptedRow(key, "contacts", contact("ct-1"));
    const wrongKey = await encryptedRow(otherKey, "contacts", contact("ct-2"));
    const wrongUser = await encryptedRow(key, "contacts", contact("ct-3"), { userId: "00000000-0000-4000-8000-000000000000" });
    const swapped = { ...(await encryptedRow(key, "notes", { id: "ct-4" })), collection: "contacts" as const };
    const { store } = await setup([good, wrongKey, wrongUser, swapped], { key });
    await store.hydrate();
    expect(store.getSnapshot().state.contacts.map((c) => c.id)).toEqual(["ct-1"]);
    expect(store.getSnapshot().undecryptable).toBe(3);
  });

  it("applies remote changes and tombstones live", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "contacts", contact("ct-1"))], { key });
    await store.hydrate();

    engine.emitRemote([await encryptedRow(key, "contacts", contact("ct-2"), { createdAt: "2026-11-20T00:00:00.000Z" })]);
    await vi.waitFor(() => expect(store.getSnapshot().state.contacts).toHaveLength(2));

    engine.emitRemote([remoteRow("ct-1", "contacts", null, { deleted: true, revision: 2 })]);
    await vi.waitFor(() => expect(store.getSnapshot().state.contacts.map((c) => c.id)).toEqual(["ct-2"]));
  });
});

describe("vault store writes", () => {
  it("encrypts saves with the item AAD and never enqueues plaintext", async () => {
    const { key, engine, store } = await setup();
    await store.hydrate();
    store.save("credentials", credential("pw-1"));
    expect(store.getSnapshot().state.credentials).toHaveLength(1);
    await store.flush();

    const change = engine.enqueued[0];
    expect(change).toMatchObject({ id: "pw-1", collection: "credentials", deleted: false });
    expect(JSON.stringify(change)).not.toContain("correct horse");
    const payload = await decryptChange(key, engine, 0);
    expect(payload.data).toMatchObject({ id: "pw-1", password: "correct horse battery staple" });
    await expect(
      decryptJson(key, change.envelope as Envelope, itemAad(USER_ID, "notes", "pw-1"))
    ).rejects.toMatchObject({ code: "decrypt_failed" });
  });

  it("keeps creation time on edits and orders new items first", async () => {
    let clock = Date.parse("2026-11-28T10:00:00.000Z");
    const { key, engine, store } = await setup([], { now: () => new Date(clock) });
    await store.hydrate();
    store.save("notes", { id: "nt-1", type: "note", title: "First", tags: [], pinned: false, createdAt: "", updatedAt: "" });
    clock += 1000;
    store.save("notes", { id: "nt-2", type: "note", title: "Second", tags: [], pinned: false, createdAt: "", updatedAt: "" });
    clock += 1000;
    store.save("notes", { id: "nt-1", type: "note", title: "First edited", tags: [], pinned: false, createdAt: "", updatedAt: "" });
    await store.flush();

    expect(store.getSnapshot().state.notes.map((n) => n.title)).toEqual(["Second", "First edited"]);
    const edit = await decryptChange(key, engine, 2);
    expect(edit.createdAt).toBe("2026-11-28T10:00:00.000Z");
    expect(engine.enqueued[2].clientUpdatedAt).toBe("2026-11-28T10:00:02.000Z");
  });

  it("ignores a stale remote row while a local write for the same item is in flight", async () => {
    const key = await generateVaultKey();
    const original = await encryptedRow(key, "contacts", contact("ct-1"));
    const { engine, store } = await setup([original], { key });
    await store.hydrate();
    store.save("contacts", { ...contact("ct-1"), label: "Edited" });
    engine.emitRemote([original]);
    await store.flush();
    expect(store.getSnapshot().state.contacts[0].label).toBe("Edited");
  });

  it("removes with cascade as tombstones and undo restores everything", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "bankAccounts", account("acc-1"), { createdAt: "2026-09-01T00:00:00.000Z" }),
      await encryptedRow(key, "debitCards", debitCard("card-1", "acc-1")),
      await encryptedRow(key, "creditCards", creditCard("cc-1", "acc-1")),
    ];
    const { engine, store } = await setup(rows, { key });
    await store.hydrate();

    const undo = store.remove("bankAccounts", "acc-1");
    await store.flush();
    let state = store.getSnapshot().state;
    expect(state.bankAccounts).toEqual([]);
    expect(state.debitCards).toEqual([]);
    expect(state.creditCards[0]).toMatchObject({ autopay: false, autopayAccountId: undefined });
    const tombstones = engine.enqueued.filter((change) => change.deleted);
    expect(tombstones.map((change) => change.id).sort()).toEqual(["acc-1", "card-1"]);
    expect(tombstones.every((change) => change.envelope === null)).toBe(true);

    engine.enqueued.length = 0;
    undo();
    undo();
    await store.flush();
    state = store.getSnapshot().state;
    expect(state.bankAccounts.map((a) => a.id)).toEqual(["acc-1"]);
    expect(state.debitCards.map((c) => c.id)).toEqual(["card-1"]);
    expect(state.creditCards[0]).toMatchObject({ autopay: true, autopayAccountId: "acc-1" });
    expect(engine.enqueued).toHaveLength(3);
    expect(store.getSnapshot().meta["acc-1"].createdAt).toBe("2026-09-01T00:00:00.000Z");
  });

  it("clears references when a contact is removed", async () => {
    const key = await generateVaultKey();
    const rows = [await encryptedRow(key, "contacts", contact("ct-1")), await encryptedRow(key, "credentials", credential("pw-1", "ct-1"))];
    const { store } = await setup(rows, { key });
    await store.hydrate();
    store.remove("contacts", "ct-1");
    expect(store.getSnapshot().state.credentials[0].contactId).toBeUndefined();
  });

  it("deletes a removed document's attachments only after the undo window", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const key = await generateVaultKey();
    const { services, store } = await setup([await encryptedRow(key, "documents", documentWithFile("doc-1"))], {
      key,
      finalizeDelayMs: 10_000,
    });
    await store.hydrate();

    const undo = store.remove("documents", "doc-1");
    undo();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(services.deletedAttachments).toEqual([]);

    store.remove("documents", "doc-1");
    await vi.advanceTimersByTimeAsync(9_000);
    expect(services.deletedAttachments).toEqual([]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(services.deletedAttachments).toEqual(["0f1e2d3c-4b5a-4968-8776-655443322110"]);
  });

  it("refuses an undo once the files were deleted and says why", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const key = await generateVaultKey();
    const engine = createFakeEngine([await encryptedRow(key, "documents", documentWithFile("doc-1"))]);
    const services = createFakeServices();
    const onError = vi.fn();
    store = createVaultStore({ userId: USER_ID, vaultKey: key, engine, services, finalizeDelayMs: 10_000, onError });
    await store.hydrate();

    const undo = store.remove("documents", "doc-1");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(services.deletedAttachments).toEqual([FILE_ID]);
    const enqueued = engine.enqueued.length;
    undo();
    expect(onError).toHaveBeenCalledWith(UNDO_EXPIRED);
    expect(store.getSnapshot().state.documents).toEqual([]);
    expect(engine.enqueued).toHaveLength(enqueued);
  });

  it("keeps failed attachment deletes and retries them after a later sync", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let clock = Date.parse("2026-11-28T12:00:00.000Z");
    const key = await generateVaultKey();
    const engine = createFakeEngine([await encryptedRow(key, "documents", documentWithFile("doc-1"))]);
    const services = createFakeServices();
    let stored: string[] = [];
    let failing = true;
    services.pendingDeletes = { read: async () => stored, write: async (ids) => void (stored = ids) };
    services.deleteAttachment = async (id) => {
      if (failing) throw new Error("offline");
      services.deletedAttachments.push(id);
    };
    store = createVaultStore({ userId: USER_ID, vaultKey: key, engine, services, finalizeDelayMs: 10_000, now: () => new Date(clock) });
    await store.hydrate();

    store.remove("documents", "doc-1");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stored).toEqual([FILE_ID]);

    failing = false;
    clock += 61_000;
    await engine.syncNow();
    await vi.waitFor(() => expect(services.deletedAttachments).toEqual([FILE_ID]));
    await vi.waitFor(() => expect(stored).toEqual([]));
  });

  it("retries deletes left over from an earlier session and never deletes files a live item still uses", async () => {
    const key = await generateVaultKey();
    const orphan = "7c6b5a49-3827-4615-a4f3-e2d1c0b9a897";
    const engine = createFakeEngine([await encryptedRow(key, "documents", documentWithFile("doc-1"))]);
    const services = createFakeServices();
    let stored = [orphan, FILE_ID];
    services.pendingDeletes = { read: async () => stored, write: async (ids) => void (stored = ids) };
    store = createVaultStore({ userId: USER_ID, vaultKey: key, engine, services });
    await store.hydrate();
    await vi.waitFor(() => expect(services.deletedAttachments).toEqual([orphan]));
    await vi.waitFor(() => expect(stored).toEqual([]));

    await expect(store.discardAttachments([FILE_ID])).resolves.toBe(0);
    expect(services.deletedAttachments).toEqual([orphan]);
  });

  it("reports discarded files that couldn't be deleted yet", async () => {
    const { services, store } = await setup();
    let stored: string[] = [];
    services.pendingDeletes = { read: async () => stored, write: async (ids) => void (stored = ids) };
    services.deleteAttachment = async () => {
      throw new Error("offline");
    };
    await store.hydrate();
    await expect(store.discardAttachments([FILE_ID])).resolves.toBe(1);
    expect(stored).toEqual([FILE_ID]);
  });

  it("revokes a live share that disappears with its only document", async () => {
    const key = await generateVaultKey();
    const share: Share = {
      id: "11111111-2222-4333-8444-555555555555",
      link: { id: "x", url: "https://vault.example/s/t#k=s", createdAt: "2026-11-27T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", allowDownload: false, views: 0 },
      documentIds: ["doc-1"],
      status: "active",
      activity: [],
    };
    const { services, store } = await setup(
      [await encryptedRow(key, "documents", documentWithFile("doc-1")), await encryptedRow(key, "shares", share as unknown as Record<string, unknown>)],
      { key }
    );
    await store.hydrate();
    store.remove("documents", "doc-1");
    await vi.waitFor(() => expect(services.revoked).toEqual([share.id]));
    expect(store.getSnapshot().state.shares).toEqual([]);
  });

  it("revokes a multi-document share when one of its documents is deleted, and undo restores it", async () => {
    const key = await generateVaultKey();
    const share: Share = {
      id: "11111111-2222-4333-8444-666666666666",
      link: { id: "y", url: "https://vault.example/s/u#k=s", createdAt: "2026-11-27T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", allowDownload: false, views: 0 },
      documentIds: ["doc-1", "doc-2"],
      status: "active",
      activity: [],
    };
    const { services, store } = await setup(
      [
        await encryptedRow(key, "documents", documentWithFile("doc-1")),
        await encryptedRow(key, "documents", { ...documentWithFile("doc-2"), files: [] }),
        await encryptedRow(key, "shares", share as unknown as Record<string, unknown>),
      ],
      { key, finalizeDelayMs: 60_000 }
    );
    await store.hydrate();
    const undo = store.remove("documents", "doc-1");
    expect(store.getSnapshot().state.shares).toEqual([]);
    undo();
    expect(store.getSnapshot().state.shares.map((item) => item.documentIds)).toEqual([["doc-1", "doc-2"]]);
    expect(services.revoked).toEqual([]);

    store.remove("documents", "doc-1");
    expect(store.getSnapshot().state.shares).toEqual([]);
  });
});

describe("vault store sealed values", () => {
  it("keeps full numbers and passwords out of state until revealed", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "bankAccounts", account("acc-1")),
      await encryptedRow(key, "creditCards", creditCard("cc-1")),
      await encryptedRow(key, "credentials", credential("pw-1")),
    ];
    const { store } = await setup(rows, { key });
    await store.hydrate();

    const state = store.getSnapshot().state;
    expect(state.bankAccounts[0].accountNumber).toBe("••••••••••5678");
    expect(state.creditCards[0].number).toBe("••••••••••••0004");
    expect(state.credentials[0].password).toBe("••••••••••••");
    expect(state.credentials[0].passwordCheck).toMatchObject({ weak: expect.any(Boolean), reuseKey: expect.any(String) });
    const visible = JSON.stringify(state);
    expect(visible).not.toContain("50100012345678");
    expect(visible).not.toContain("5500000000000004");
    expect(visible).not.toContain("correct horse");

    expect((await store.reveal("bankAccounts", "acc-1"))?.accountNumber).toBe("50100012345678");
    expect((await store.reveal("creditCards", "cc-1"))?.number).toBe("5500000000000004");
    const full = await store.reveal("credentials", "pw-1");
    expect(full?.password).toBe("correct horse battery staple");
    expect(full).not.toHaveProperty("passwordCheck");
    expect(await store.reveal("debitCards", "cc-1")).toBeNull();
  });

  it("keeps the real value when an item is saved with its placeholder, and replaces it when changed", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "creditCards", creditCard("cc-1"))], { key });
    await store.hydrate();

    store.save("creditCards", { ...store.getSnapshot().state.creditCards[0], nickname: "Travel" });
    await store.flush();
    let payload = await decryptChange(key, engine, 0);
    expect(payload.data).toMatchObject({ nickname: "Travel", number: "5500000000000004" });
    expect(payload.data).not.toHaveProperty("passwordCheck");

    store.save("creditCards", { ...store.getSnapshot().state.creditCards[0], number: "4111111111111111" });
    await store.flush();
    payload = await decryptChange(key, engine, 1);
    expect(payload.data.number).toBe("4111111111111111");
    expect(store.getSnapshot().state.creditCards[0].number).toBe("••••••••••••1111");
    expect((await store.reveal("creditCards", "cc-1"))?.number).toBe("4111111111111111");
  });

  it("restores the real values when a delete is undone", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "credentials", credential("pw-1"))], { key });
    await store.hydrate();

    const undo = store.remove("credentials", "pw-1");
    await store.flush();
    undo();
    await store.flush();
    const restored = engine.enqueued.findIndex((change, index) => index > 0 && !change.deleted);
    expect((await decryptChange(key, engine, restored)).data.password).toBe("correct horse battery staple");
  });

  it("keeps card CVV and PIN sealed in state and stored on save until changed", async () => {
    const key = await generateVaultKey();
    const stored = { ...creditCard("cc-1"), cvv: "123", pin: "4321" };
    const { engine, store } = await setup([await encryptedRow(key, "creditCards", stored)], { key });
    await store.hydrate();

    const view = store.getSnapshot().state.creditCards[0];
    expect(view.cvv).toBe("••••");
    expect(view.pin).toBe("••••");
    expect(JSON.stringify(store.getSnapshot().state)).not.toContain("4321");
    expect(await store.reveal("creditCards", "cc-1")).toMatchObject({ cvv: "123", pin: "4321" });

    store.save("creditCards", { ...view, nickname: "Travel" });
    await store.flush();
    expect((await decryptChange(key, engine, 0)).data).toMatchObject({ nickname: "Travel", cvv: "123", pin: "4321" });

    store.save("creditCards", { ...store.getSnapshot().state.creditCards[0], cvv: "999", pin: undefined });
    await store.flush();
    const payload = await decryptChange(key, engine, 1);
    expect(payload.data.cvv).toBe("999");
    expect(payload.data).not.toHaveProperty("pin");
    expect(store.getSnapshot().state.creditCards[0].cvv).toBe("••••");
  });

  it("flags reused passwords without keeping them in state", async () => {
    const key = await generateVaultKey();
    const rows = [await encryptedRow(key, "credentials", credential("pw-1")), await encryptedRow(key, "credentials", { ...credential("pw-2"), name: "Bank" })];
    const { store } = await setup(rows, { key });
    await store.hydrate();
    const [a, b] = store.getSnapshot().state.credentials;
    expect(a.passwordCheck?.reuseKey).toBe(b.passwordCheck?.reuseKey);
  });
});

describe("vault store singletons, access and sharing", () => {
  it("stores profile and preferences as singleton items without derived fields", async () => {
    const { key, engine, store } = await setup();
    await store.hydrate();
    store.setAccount({ createdAt: "2024-03-10T00:00:00.000Z" });
    store.updateProfile({ name: "Asha Rao", vaultId: "VLT-FAKE" });
    store.setPreference("maskByDefault", false);
    await store.flush();

    const { state, account } = store.getSnapshot();
    expect(account.createdAt).toBe("2024-03-10T00:00:00.000Z");
    expect(state.profile).toMatchObject({ name: "Asha Rao", vaultId: vaultIdFor(USER_ID), memberSince: "10-03-2024" });
    expect(state.preferences.maskByDefault).toBe(false);
    expect(engine.enqueued.map((c) => [c.id, c.collection])).toEqual([
      ["profile", "profile"],
      ["preferences", "preferences"],
    ]);
    const profile = await decryptChange(key, engine, 0);
    expect(profile.data).toEqual({ name: "Asha Rao" });
  });

  it("records access inside the encrypted item without bumping the edit time, throttled", async () => {
    let clock = Date.parse("2026-11-28T12:00:00.000Z");
    const key = await generateVaultKey();
    const row = await encryptedRow(key, "credentials", credential("pw-1"), { clientUpdatedAt: "2026-11-10T08:00:00.000Z" });
    const { engine, store } = await setup([row], { key, now: () => new Date(clock) });
    await store.hydrate();

    store.markAccessed("credentials", "pw-1");
    store.markAccessed("credentials", "pw-1");
    store.markAccessed("notes", "pw-1");
    await store.flush();
    expect(engine.enqueued).toHaveLength(1);
    expect(engine.enqueued[0].clientUpdatedAt).toBe("2026-11-10T08:00:00.000Z");
    expect((await decryptChange(key, engine, 0)).accessedAt).toBe("2026-11-28T12:00:00.000Z");
    expect(store.getSnapshot().meta["pw-1"]).toMatchObject({ accessedAt: "2026-11-28T12:00:00.000Z", updatedAt: "2026-11-10T08:00:00.000Z" });

    clock += 61_000;
    store.markAccessed("credentials", "pw-1");
    await store.flush();
    expect(engine.enqueued).toHaveLength(2);
  });

  it("creates a share through the sharing service and saves it encrypted", async () => {
    const key = await generateVaultKey();
    const { engine, services, store } = await setup([await encryptedRow(key, "documents", documentWithFile("doc-1"))], { key });
    await store.hydrate();

    const share = await store.createShare({
      documentIds: ["doc-1", "missing"],
      expiresAt: "2026-12-01T00:00:00.000Z",
      allowDownload: true,
      recipient: "Bank",
      password: "",
    });
    await store.flush();
    expect(services.created[0]).toMatchObject({ documents: ["doc-1"], allowDownload: true, password: null, maxViews: null });
    expect(share).toMatchObject({ status: "active", documentIds: ["doc-1"], link: { recipient: "Bank", views: 0 } });
    expect(store.getSnapshot().state.shares).toHaveLength(1);
    const saved = engine.enqueued.at(-1)!;
    expect(saved.collection).toBe("shares");
    expect(JSON.stringify(saved)).not.toContain("#k=secret");

    await store.revokeShare(share.id);
    expect(services.revoked).toEqual([share.id]);
    expect(store.getSnapshot().state.shares[0].status).toBe("revoked");
  });

  it("refuses to create a share without documents", async () => {
    const { services, store } = await setup();
    await store.hydrate();
    await expect(store.createShare({ documentIds: ["nope"], expiresAt: "2026-12-01T00:00:00.000Z", allowDownload: false })).rejects.toThrow();
    expect(services.created).toEqual([]);
  });

  it("does not mark a share revoked when the server call fails", async () => {
    const key = await generateVaultKey();
    const share = { id: "s-1", link: { id: "s-1", url: "u", createdAt: "", expiresAt: "2099-01-01T00:00:00.000Z", allowDownload: false, views: 0 }, documentIds: [], status: "active", activity: [] };
    const { services, store } = await setup([await encryptedRow(key, "shares", share)], { key });
    services.revokeShareLink = async () => {
      throw new Error("offline");
    };
    await store.hydrate();
    await expect(store.revokeShare("s-1")).rejects.toThrow("offline");
    expect(store.getSnapshot().state.shares[0].status).toBe("active");
  });

  it("erases everything except contacts, profile and preferences, and cleans up the cloud", async () => {
    const key = await generateVaultKey();
    const share = { id: "s-1", link: { id: "s-1", url: "u", createdAt: "", expiresAt: "2099-01-01T00:00:00.000Z", allowDownload: false, views: 0 }, documentIds: ["doc-1"], status: "active", activity: [] };
    const rows = [
      await encryptedRow(key, "documents", documentWithFile("doc-1")),
      await encryptedRow(key, "shares", share),
      await encryptedRow(key, "contacts", contact("ct-1")),
      await encryptedRow(key, "notes", { id: "nt-1", title: "x" }),
      await encryptedRow(key, "profile", { name: "Keep" }, { id: "profile" }),
    ];
    const { engine, services, store } = await setup(rows, { key });
    await store.hydrate();
    await store.eraseAll();

    const { state } = store.getSnapshot();
    expect(state.documents).toEqual([]);
    expect(state.notes).toEqual([]);
    expect(state.shares).toEqual([]);
    expect(state.contacts).toHaveLength(1);
    expect(state.profile.name).toBe("Keep");
    expect(engine.enqueued.filter((c) => c.deleted).map((c) => c.id).sort()).toEqual(["doc-1", "nt-1", "s-1"]);
    expect(services.revoked).toEqual(["s-1"]);
    expect(services.deletedAttachments).toEqual(["0f1e2d3c-4b5a-4968-8776-655443322110"]);
  });
});

describe("vault store disposal", () => {
  it("flushes pending writes, wipes decrypted state and stops the engine", async () => {
    const key = await generateVaultKey();
    const { engine, store } = await setup([await encryptedRow(key, "notes", { id: "nt-1", title: "Secret" })], { key });
    await store.hydrate();
    store.save("notes", { id: "nt-2", type: "note", title: "Late", tags: [], pinned: false, createdAt: "", updatedAt: "" });
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.getSnapshot().state.notes.length));
    await store.dispose();

    expect(engine.enqueued.map((c) => c.id)).toEqual(["nt-2"]);
    expect(engine.stopped).toBe(true);
    expect(store.getSnapshot().state.notes).toEqual([]);
    expect(store.getSnapshot().phase).toBe("loading");
    expect(seen.at(-1)).toBe(0);

    store.save("notes", { id: "nt-3", type: "note", title: "After", tags: [], pinned: false, createdAt: "", updatedAt: "" });
    expect(engine.enqueued).toHaveLength(1);
  });
});
