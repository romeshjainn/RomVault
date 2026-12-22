# RomOS final report

14 December 2026. All features in `docs/ROMOS_SCREEN_REQUIREMENTS.md` are built. Nothing is committed, pushed, deployed or applied to the live database.

## Test results (final code)

| Check | Result |
|---|---|
| Full test suite | 2,403 passed in 200 files; 1 known rare case recorded as an expected failure |
| Typecheck, lint, production build | Pass (build used placeholder settings) |
| Money review | 3 independent rounds; every wrong balance found in ordinary use is fixed, except the limits below |
| Security review | Nothing critical or high; all 9 findings fixed |
| Browser | Main screens at 375 / 768 / 1280, light and dark; main forms mostly at 375 light |
| Android code | Compiles against Android 14 (API 34); 8 unit tests pass |

**Not tested:** a real phone, the GitHub workflows, the new migrations on the live database, offline use in a real browser, Notes and Shared links screenshots, and the Quick update and Move money forms in a browser (their logic has tests).

## Go-live steps, in this order

1. **Backup:** in the live app, export a backup and check that it opens.
2. **Nightly backup:** add the GitHub secrets in `env.md` part B, run the workflow by hand and check that it's green. All 12 checked runs so far failed because the secrets are missing.
3. **Commit, but don't push yet.** Pushing to `main` puts the app live.
4. **Database:** run `npx supabase@latest migration list --remote`. If the remote history is empty, follow `migration repair` in [DATABASE.md](DATABASE.md) first. Then run `npx supabase@latest db push --remote`. It should apply only `20261214000100` and `20261214000200`.
5. **Deploy:** push to `main`. Vercel deploys by itself; it doesn't wait for the GitHub checks.
6. **Every device:** open the app and let it update.
7. **Settings > About:** apply "Move Money Owed".
8. **Android:** add the signing values (`env.md` part C). Run Actions > Android with "Publish the release" **unticked**. If green, run it again ticked, then install the APK over the old app. **Don't uninstall first.**
9. **Phone checks:** stage 6 of [TESTING_PLAN.md](TESTING_PLAN.md).

If the signing values are added before step 5, the push publishes an Android release by itself. Add them after, or make yourself a required reviewer.

## What changed

**Database**
- Two new migrations: the `debts` collection, and an owner-only function that shows which updates are applied. Both can be run twice safely.
- After an update, a device re-reads items its old version didn't understand.
- Details: [DATABASE.md](DATABASE.md).

**Cleanup**
- Deleted unused components, starter images, old progress files and `yarn.lock`. Everything is restorable from git.
- Vercel now installs with `npm ci`, the same as the checks.

**Android builds**
- New `android.yml`: builds only when native code changed, then signs, checks and publishes to GitHub Releases. The app offers the new version in Settings > About.
- Details: [RELEASING_ANDROID.md](RELEASING_ANDROID.md).

**Web updates (OTA)**
- Full phone storage no longer blocks an update.
- There is no separate preview channel in the Android app. Use a Vercel preview link in a browser with a test account.
- Details, including rollback: [OTA.md](OTA.md).

## Known limits

**Money**
- Two devices changing the same account before syncing: the newer balance wins. Check the balance afterwards.
- Until you answer "Is this the same payment?", a payment and its bank message may both count.
- "Spent" typed for money the shown balance already includes is taken off twice. Nothing asks.
- Cash or wallet balances you typed may already include a payment. Nothing asks.
- Undoing a payment matched to a bank message, then signing out soon after, can count that amount twice (rare).
- A bank message that appears with an old timestamp after Vault has read past it can be missed (rare).
- Several payments of the same amount close together can be matched to the wrong message.

**App**
- Don't roll back to an older build while any device has unsynced debts. Old builds can't restore new backups.
- 54 of 171 brands show initials until their icon is added in `lib/logos`.
- The scanner can't read HEIC photos.
- On the web, the browser Back button leaves the page instead of closing a pop-up. On Android, Back is meant to close it; check on the phone.
- After creating a new recovery key, fingerprint unlock must be turned on again.
- The Android workflow always uses `https://romevault.vercel.app`. A custom domain needs a change there.
