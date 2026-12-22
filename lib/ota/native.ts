import { loadNativePlugin } from "@/lib/native/bridge";

export type NativeInfo = {
  version: string;
  build: number;
  nativeApi: number;
  builtAt: string;
};

type AppInfoPlugin = {
  getInfo(): Promise<{ version: string; build: number; nativeApi: number; builtAt: number }>;
};

export const LEGACY_NATIVE_API = 1;

export async function getNativeInfo(): Promise<NativeInfo | null> {
  try {
    const loaded = await loadNativePlugin<AppInfoPlugin>("AppInfo");
    if (!loaded) return null;
    const info = await loaded.plugin.getInfo();
    return { version: info.version, build: info.build, nativeApi: info.nativeApi, builtAt: new Date(info.builtAt).toISOString() };
  } catch {
    return null;
  }
}
