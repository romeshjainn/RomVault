import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const JAVA = "android/app/src/main/java/com/vault/personal";
const INHERITED = ["addListener", "removeAllListeners", "checkPermissions", "requestPermissions"];

const CONTRACTS = {
  AppInfo: ["lib/ota/native.ts", "AppInfoPlugin"],
  AppUpdater: ["lib/native/app-updater.ts", "AppUpdaterPlugin"],
  BiometricVault: ["lib/vault/biometric-store.ts", "BiometricPlugin"],
  FileSaver: ["lib/native/file-saver.ts", "FileSaverPlugin"],
  ShareInbox: ["lib/share-inbox/native.ts", "ShareInboxPlugin"],
  SmsReader: ["lib/sms/native.ts", "SmsReaderPlugin"],
  WidgetBridge: ["lib/widgets/native.ts", "WidgetBridgePlugin"],
} as const;

const javaPlugins = new Map(
  readdirSync(JAVA)
    .filter((file) => file.endsWith("Plugin.java"))
    .map((file) => {
      const source = readFileSync(join(JAVA, file), "utf8");
      const name = /@CapacitorPlugin\(name = "(\w+)"/.exec(source)?.[1] ?? file;
      return [name, [...source.matchAll(/@PluginMethod[^\n]*\s+public void (\w+)\(/g)].map((match) => match[1])] as const;
    }),
);

function webMethods([file, type]: readonly [string, string]) {
  const body = new RegExp(`type ${type} = \\{([\\s\\S]*?)\\n\\};`).exec(readFileSync(file, "utf8"))?.[1] ?? "";
  return [...body.matchAll(/^ {2}(\w+)\(/gm)].map((match) => match[1]);
}

describe("web and native contract", () => {
  it("covers every plugin the app registers", () => {
    const registered = [...readFileSync(join(JAVA, "MainActivity.java"), "utf8").matchAll(/registerPlugin\((\w+)Plugin\.class\)/g)].map((match) => match[1]);
    expect([...javaPlugins.keys()].sort()).toEqual(Object.keys(CONTRACTS).sort());
    expect(registered.sort()).toEqual(Object.keys(CONTRACTS).sort());
  });

  it.each(Object.entries(CONTRACTS))("%s has the same methods on both sides", (name, contract) => {
    const web = webMethods(contract).filter((method) => !INHERITED.includes(method));
    expect(web.length).toBeGreaterThan(0);
    expect(web.sort()).toEqual([...(javaPlugins.get(name) ?? [])].sort());
  });

  it("never asks for a newer native level than the source reports", () => {
    const nativeApi = Number(/"NATIVE_API", "(\d+)"/.exec(readFileSync("android/app/build.gradle", "utf8"))?.[1]);
    const { minNativeApi } = JSON.parse(readFileSync("ota.config.json", "utf8")) as { minNativeApi: number };
    expect(nativeApi).toBeGreaterThanOrEqual(minNativeApi);
  });
});
