# OTA updates

Vault's Android app is a thin shell that loads the deployed web app. A web change reaches phones without a new APK; a native change needs a new APK (see `RELEASING_ANDROID.md`).

## How it works

1. Every build is stamped (`lib/ota/stamp.ts`): `id` (commit + build time), version, commit, channel (`production`, `preview` or `local`) and the minimum native API it needs (`ota.config.json`). The stamp is exposed as `/ota/manifest.json` (`app/ota/manifest.json/route.ts`) with a SHA-256 for every shipped `.js`, `.css` and `.woff2` file under `/_next/static` (files over 2 MB are skipped). Every page response carries `x-vault-build` and `x-vault-min-native`.
2. In the Android app only (`components/ota/ota-controller.tsx`): after 3 seconds of a launch the build is confirmed, then the app checks for an update, again whenever it returns to the foreground or comes back online (at most every 5 minutes), and from Settings > About.
3. The check and download run in the service worker (`public/sw.js`, rules in `lib/pwa/sw-rules.ts`; change both together). It downloads every asset of the new build into its own cache and checks each hash against the manifest before storing it. One bad hash, a network error or a full disk rejects the whole download. The new build becomes "staged" only when all assets and the signed-in pages are saved.
4. The update installs on the next launch (the toast "Update ready" or Settings > Restart). The old build stays confirmed until the new one proves it boots.
5. "Confirmed" means a build ran for 3 seconds without crashing and its offline copy is complete. Then the old bundle is deleted.

Without a signed-in session the app can't save the pages, so the build stays unconfirmed (and uncounted) until the user signs in.

## What OTA can and can't change

| Can (web only) | Needs a new APK/AAB |
|---|---|
| Screens, logic, styles, fonts, copy | Capacitor plugins, native Java/Kotlin, widgets |
| Anything under `app/`, `components/`, `lib/` | Permissions, manifest, Gradle, icons, app id |
| | A web build that calls a native feature the installed APK lacks |

A web build that needs newer native code must raise `minNativeApi` in `ota.config.json` and the APK must report that level (`AppInfo` plugin). Phones on an older APK then keep the last compatible build and Settings > About shows "New app needed" with the installer. Leave `minNativeApi` alone otherwise.

### Native API levels

- Raise `NATIVE_API` in `android/app/build.gradle` by one whenever the web app gets a new plugin or plugin method to call. The web app must check for the plugin and keep working without it, so `minNativeApi` normally stays put.
- Load app plugins through `loadNativePlugin` in `lib/native/bridge.ts`. It returns nothing in a browser or an older APK. For a new method on an existing plugin, also check the native API level.
- `tests/native/contract.test.ts` compares the Java methods with the TypeScript types and fails when `minNativeApi` is higher than `NATIVE_API`.
- Level 4 adds `FileSaver` (saves to Downloads on Android 10 and newer).

## Rollback

- A new build that is launched but not confirmed is counted. After 2 such launches the third is served the confirmed build instead, and the new build is blocked for 24 hours, then tried again. Leaving the app early does not count; a crash screen (`error.tsx`, `global-error.tsx`) or a chunk whose hash doesn't match the manifest rolls back at once.
- The confirmed build is served from its own offline copy, so it works even when the new deployment is broken. A server error (5xx) on a page also falls back to it.
- Settings > About shows "Update failed: Vault went back to the last working version" during the block.
- Rolling back is code only. Data is not rolled back (see below).

## Data across versions

- All IndexedDB databases are at version 1. A newer build must not raise a version, drop a store or rename a field without an older build still being able to open it.
- New fields must be optional. An older build keeps fields it doesn't know when it saves a record, but this is not covered by a test.
- A newer collection (for example `debts`) is skipped by an older build during sync, and its sync position moves past it. After a rollback, rows written by other devices in that window don't reach this device until its local copy is rebuilt from the server. There is no screen for that today.
- Because a rollback only happens before a build is confirmed (3 seconds, usually before unlock), a rolled-back build has normally written nothing. The exception is Vercel's own rollback: the server then serves an older build as if it were new, and the app accepts it. Treat a Vercel rollback like a downgrade and avoid it after a data-shape change.

## Channels

- `production`: the live Vercel production deployment. The Android app only accepts a manifest whose channel matches its own build, so a preview build is never installed on a production app.
- `preview`: any other Vercel deployment. It lives on a different origin, so it has its own sign-in and local data, and the Android app (one fixed production URL) can't load it. Test previews in a desktop or phone browser at the Vercel preview URL. Previews use the same Supabase project: use a test account, never real data. In a browser, Settings > About compares the preview build with the one the browser runs; the in-place installer is Android only.
- `local`: `npm run dev` and local builds. OTA is off.

## Troubleshooting

| Symptom | Check |
|---|---|
| "Couldn't check" | Offline, or `/ota/manifest.json` returns an error. Run `node scripts/verify-ota.mjs <origin>`. |
| "Update available" for days; "download didn't finish" | Network or full storage. It retries on the next foreground or online event. Free space, then Settings > About > Check. |
| "New app needed" | The web build requires a higher `minNativeApi` than the installed APK reports. Install the new APK. |
| "Update failed" | The build crashed or failed to boot twice. Fix it and deploy again; it is retried after 24 hours, or immediately when the next build ships. |
| Stuck on an old build | Sign out and in (the offline copy needs a signed-in session), then Check. As a last resort clear the app's storage. |
| Release check | After a production deploy, `scripts/verify-ota.mjs <origin> <commit>` confirms the manifest, every hash, the channel and that pages and manifest are the same build. |

Not covered by automated tests and needing a real phone: the service worker inside the Android WebView, an update during a real network drop, a genuinely full disk, and the Vercel rollback case.
