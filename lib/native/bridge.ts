import { isNativeAndroid } from "@/lib/sms/native";

export type NativePluginName = "AppInfo" | "AppUpdater" | "BiometricVault" | "FileSaver" | "ShareInbox" | "SmsReader" | "WidgetBridge";

export async function loadNativePlugin<T>(name: NativePluginName): Promise<{ plugin: T } | null> {
  if (!isNativeAndroid()) return null;
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (!Capacitor.isPluginAvailable(name)) return null;
  return { plugin: registerPlugin<T>(name) };
}
