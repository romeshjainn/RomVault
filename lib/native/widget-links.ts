import { isNativeAndroid } from "@/lib/sms/native";

const HANDLED_KEY = "vault:widget-link";
const WIDGET_PATHS = new Set(["/credit-cards", "/bank-accounts"]);

export function widgetPath(value: unknown): string | null {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const { protocol, host, pathname, searchParams } = new URL(value);
  const id = searchParams.get("id");
  if (protocol !== "vault:" || host !== "widget" || !WIDGET_PATHS.has(pathname) || !id) return null;
  return `${pathname}?id=${encodeURIComponent(id)}`;
}

export async function listenForWidgetTaps(navigate: (path: string) => void): Promise<() => void> {
  if (!isNativeAndroid()) return () => undefined;
  const [{ Capacitor }, { App }] = await Promise.all([import("@capacitor/core"), import("@capacitor/app")]);
  if (!Capacitor.isPluginAvailable("App")) return () => undefined;
  const open = (url: unknown) => {
    const path = widgetPath(url);
    if (path) navigate(path);
  };
  const launch = (await App.getLaunchUrl())?.url;
  if (launch && sessionStorage.getItem(HANDLED_KEY) !== launch) {
    sessionStorage.setItem(HANDLED_KEY, launch);
    open(launch);
  }
  const listener = await App.addListener("appUrlOpen", ({ url }) => open(url));
  return () => void listener.remove();
}
