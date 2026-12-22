import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";

let db: TestDb;
let userId: string;

beforeAll(async () => {
  db = await createTestDb();
  userId = await db.createUser();
});

afterAll(async () => {
  await db.close();
});

const insert = (kind: string) =>
  db.asServiceRole((tx) => tx.query("insert into public.security_events (user_id, kind) values ($1, $2)", [userId, kind]));

describe("sign-in failure events", () => {
  it("accepts the new kinds and every older one, and refuses unknown kinds", async () => {
    for (const kind of ["sign_in_failed", "sign_in_locked", "signed_in", "device_removed", "remote_recovery_locked"]) await insert(kind);
    await expect(insert("made_up")).rejects.toThrow("security_events_kind_check");
  });

  it("can't be written by a signed-in browser", async () => {
    await expect(
      db.asUser(userId, (tx) => tx.query("insert into public.security_events (user_id, kind) values ($1, 'sign_in_failed')", [userId])),
    ).rejects.toThrow();
  });
});
