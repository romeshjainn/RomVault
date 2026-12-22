# Releasing the Android app

Web changes reach phones through OTA and need no APK. Native changes need a new APK, which GitHub Actions builds, signs and publishes once you have added the signing key.

The app looks at the latest release of `romeshjainn/Rom-Vault` on GitHub. It offers an update only when that release has a higher version code than the installed app.

The workflows described here haven't run on GitHub yet. Treat the first run as a test (see "First release").

## What runs when

| Workflow | Runs on | What it does |
|---|---|---|
| `ci.yml` | Pull requests, pushes to `main` | Migration check, typecheck, lint, tests, production web build |
| `android.yml` | Pull requests, pushes to `main`, by hand | Checks for native changes, then builds and, on `main`, releases |
| `ota.yml` | After Vercel reports a successful deployment of `main` | Checks the published web bundle |

`android.yml` has four jobs:

1. **Check for native changes** runs `scripts/android-plan.mjs`. It compares the commit with the last published Android release, or with the base branch on a pull request.
2. **Compile and test the Android app** runs only when native code changed. It makes a debug build and runs the JUnit tests, without secrets. For a release it also makes an unsigned APK and AAB.
3. **CI** runs `ci.yml` again for the same commit. A release can't go out if it fails.
4. **Sign and publish** runs only on `main`. It signs the files, checks the key, package name and version code, then publishes the release.

### What counts as a native change

| Change | Compiled | New APK |
|---|---|---|
| `android/**`, `capacitor.config.ts`, `native-shell/**` | Yes | Yes |
| Capacitor or native plugin versions in `package-lock.json` | Yes | Yes |
| JUnit tests, `android.yml`, the Android scripts | Yes | No |
| Markdown, `.gitignore`, `version.properties`, `@capacitor/cli` | No | No |
| Everything else (web code) | No | No |

Until the first release is published, every push to `main` counts as needing an APK.

### Version numbers

The version code is one higher than the highest of: every `v1.0.N` tag and release, `android/app/version.properties`, and 4 (the last build installed by hand). The version name is `1.0.<version code>`. Nothing is committed back to `main`.

To rebuild a release with the same number, check out its tag, run `npm ci` and `npx cap sync android`, then in `android` run `./gradlew assembleRelease -PvaultVersionCode=<number>`.

## Set up signing (once)

Use the key that signed the app already on your phone. Any other key makes an APK that phones refuse.

1. On GitHub, open Settings, Environments, and create `android-release`.
2. Under "Deployment branches and tags", allow only `main`. You can also add yourself as a required reviewer, so every release waits for your approval.
3. Add these to that environment:

| Name | Type | Value |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | Secret | The keystore file, encoded as base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Secret | `storePassword` from `android/keystore.properties` |
| `ANDROID_KEY_ALIAS` | Secret | `keyAlias` from the same file |
| `ANDROID_KEY_PASSWORD` | Secret | `keyPassword` from the same file |
| `ANDROID_CERT_SHA256` | Variable | SHA-256 fingerprint of the signing certificate |

With the GitHub CLI in PowerShell, the key goes straight to GitHub without touching the clipboard, the screen or another file. The last three `secret` commands ask for the value and hide it:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\your.keystore")) | gh secret set ANDROID_KEYSTORE_BASE64 --env android-release
gh secret set ANDROID_KEYSTORE_PASSWORD --env android-release
gh secret set ANDROID_KEY_ALIAS --env android-release
gh secret set ANDROID_KEY_PASSWORD --env android-release
```

### The fingerprint

The fingerprint is public. The committed `public/downloads/rom-vault.apk` (1.0.5) is signed with:

```
acc8c4227050790397055ed13c4dcbbf728f755bd0bc959daba2c47de17e8c12
```

Check that your keystore shows the same value after `SHA256:` before you use it. Colons and capitals don't matter. `keytool` asks for the password:

```powershell
keytool -list -v -keystore "C:\path\to\your.keystore"
gh variable set ANDROID_CERT_SHA256 --env android-release --body "<fingerprint>"
```

Never commit the keystore or `keystore.properties`, and keep an offline backup of both. GitHub can't give a secret back to you.

## First release

1. Add the secrets and the variable.
2. Open Actions, Android, Run workflow. Choose `main`, untick "Publish the release", and run it. This builds, signs and checks everything without publishing.
3. If it's green, run it again with the box ticked.
4. Version 1.0.4 (build 4) and older have no updater. Download `rom-vault.apk` from the release page on the phone and install it over the current app. Don't uninstall first: that deletes the data stored on the phone.
5. Later releases are offered in the app, under Settings, About.

Once the secrets exist, a push to `main` with native changes publishes by itself, including the first one.

To run it by hand later, use the same Run workflow button. It makes a new version even if nothing native changed. The optional notes are shown in the app.

## What a release must contain

| Part | Value |
|---|---|
| Tag | `v<versionName>`, for example `v1.0.5` |
| State | Published. Drafts and pre-releases are ignored. |
| Asset | `rom-vault.apk`, signed with the same key as the installed app |
| Asset | `rom-vault.json`, shown below |
| Notes | Optional. Shown in the app as plain text. |

```json
{
  "versionCode": 5,
  "versionName": "1.0.5",
  "sha256": "64 hex characters: the SHA-256 of rom-vault.apk"
}
```

The asset names must match exactly. If either file is missing, the app reports no update. Don't publish other kinds of releases as "latest": they would hide the Android one.

The signed AAB isn't part of the release. It's kept for 90 days as an artifact of the workflow run.

## Building on your computer

`npm run android:build` still works and signs with `android/keystore.properties`. Every local release build raises `VERSION_CODE` in `android/app/version.properties`.

GitHub doesn't update that file. Before a local release build, set `VERSION_CODE` to the latest published number, or the result will be too old to install.

The command writes both release files to `android/app/build/outputs/github-release/`. To publish by hand, create the release with the tag above and upload those two files together. The tag must point to a commit on `main`.

## What the app checks before installing

- Downloads use HTTPS and GitHub hosts only, including redirects.
- The file's SHA-256 matches `rom-vault.json`.
- The package name and signing certificate match the installed app.
- The version code inside the APK matches `rom-vault.json` and is higher than the installed one.

Android then asks the user to confirm. The first time, Android also asks them to allow Vault to install apps.

## Web updates and Vercel

Vercel deploys every push to `main` on its own. It doesn't wait for GitHub Actions, so a commit that fails CI can still go live and reach phones through OTA.

Vercel's [Deployment Checks](https://vercel.com/docs/deployment-checks) can hold a production deployment until GitHub checks pass:

1. In the Vercel project, open Settings, Build and Deployment, Deployment Checks, Add Checks, GitHub.
2. Select "Migration safety check" and "Typecheck, lint, test, build".
3. Don't select "Verify published OTA bundle". It needs the deployment to be live, so each would wait for the other.

Two things aren't confirmed. Vercel's documentation doesn't say whether the Hobby plan includes this, and it speaks of custom production domains, while this app uses a `vercel.app` address. Test it with a harmless commit. If Vercel reports success before it promotes the deployment, `ota.yml` can fail after waiting five minutes. Run it again once the deployment is live.

The free alternative is to work on a branch, open a pull request, and merge only when the checks are green. A ruleset on `main` (Settings, Rules) can enforce that.

## The APK in `public/downloads`

Keep `public/downloads/rom-vault.apk` and `lib/android-release.json` for now. The download buttons in Settings use that address, and for version 1.0.4 and older it's the only way to get a new APK from inside the app. GitHub Actions doesn't update these two files, so that button keeps offering 1.0.5 until you do.

After the first GitHub release works, the better option is to redirect `/downloads/rom-vault.apk` to `https://github.com/romeshjainn/Rom-Vault/releases/latest/download/rom-vault.apk`. The old address then always gives the newest version and the file can leave the repository. The version shown in Settings needs the same change.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Android release skipped" | The message lists the missing secrets or variable. Check that they're in the `android-release` environment, then run the workflow by hand. |
| "signed with a different key" | The keystore or `ANDROID_CERT_SHA256` is wrong. Compare both with the fingerprint above. Don't change the variable just to make it pass. |
| "keystore password was incorrect" or "failed to decrypt safe contents" | Set the password secrets again. If that doesn't help, encode the keystore again. |
| "doesn't contain the published release" | An old run was restarted, or the release tag isn't on `main`. Run the workflow from the latest `main`. |
| No APK after a push | Open "Check for native changes" in the run. It lists the reasons, or says there are none. |
| Release blocked by CI | Fix the failing check. The release waits for it on purpose. |
| SDK package not found | Update `ANDROID_PLATFORM` and `ANDROID_BUILD_TOOLS` in `android.yml` when `compileSdkVersion` or the Android Gradle plugin changes. |
| Gradle checksum mismatch | When you change the Gradle version, also change `distributionSha256Sum`. Gradle publishes it next to each download. |
| The phone says the app isn't installed | The APK has a different key, or a lower version code than the installed app. |
| A bad release went out | Fix it and publish a higher version code. Phones can't go back to a lower one. Don't delete old tags. |

## Things to know

- Keep the signing key safe. An APK signed with another key is refused by the app and by Android.
- Pull requests never get the signing secrets. The job that signs runs no npm or Gradle code.
- Keep `minNativeApi` in `ota.config.json` as it is unless the web app can't work without the new native features. The source reports native API 4. See "Native API levels" in `OTA.md`.

## Changing the domain or the repository

The web address and the GitHub repository are written in several places. Change them together, then publish a new APK:

| Value | Where |
|---|---|
| Web address | `VAULT_APP_URL` or the default in `capacitor.config.ts` |
| Web address | `.github/workflows/ota.yml` |
| Repository | `LATEST` in `android/app/src/main/java/com/vault/personal/AppReleaseSource.java` |
| Repository path | `android/app/src/main/java/com/vault/personal/AppUpdateRules.java` |

Phones keep the address and repository of the APK they have. Keep the old ones working until every phone has the new APK. A new web address is also a new origin: the phone needs a fresh sign-in and a new offline copy, so sync all changes first.
