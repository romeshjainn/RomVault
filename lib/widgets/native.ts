import { loadNativePlugin } from "@/lib/native/bridge";
import { buildWidgetSnapshot, type WidgetSnapshot, type WidgetSource } from "@/lib/widgets/snapshot";

export type WidgetOptions = { enabled: boolean; showAmounts: boolean };
export type WidgetStatus = WidgetOptions & { selected: string[] };

type WidgetBridgePlugin = {
  getStatus(): Promise<WidgetStatus>;
  setOptions(options: WidgetOptions): Promise<WidgetStatus>;
  push(options: { snapshot: WidgetSnapshot }): Promise<WidgetStatus>;
  clearSnapshot(): Promise<WidgetStatus>;
};

const OFF: WidgetOptions = { enabled: false, showAmounts: false };

async function loadBridge(): Promise<{ bridge: WidgetBridgePlugin } | null> {
  const loaded = await loadNativePlugin<WidgetBridgePlugin>("WidgetBridge");
  return loaded && { bridge: loaded.plugin };
}

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

export async function getWidgetStatus(): Promise<WidgetStatus | null> {
  const loaded = await loadBridge();
  return loaded ? loaded.bridge.getStatus() : null;
}

export function setWidgetOptions(options: WidgetOptions): Promise<WidgetStatus | null> {
  return enqueue(async () => {
    const loaded = await loadBridge();
    return loaded ? loaded.bridge.setOptions(options) : null;
  });
}

export function syncWidgets(source: WidgetSource): Promise<void> {
  return enqueue(async () => {
    const loaded = await loadBridge();
    if (!loaded) return;
    const { bridge } = loaded;
    const status = await bridge.getStatus();
    if (!status.enabled) return;
    if (source.bankAccounts.length === 0 && source.creditCards.length === 0) await bridge.clearSnapshot();
    else await bridge.push({ snapshot: buildWidgetSnapshot(source, status) });
  });
}

export async function clearWidgets(): Promise<void> {
  await setWidgetOptions(OFF);
}
