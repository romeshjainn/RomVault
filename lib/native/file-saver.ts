import { loadNativePlugin } from "@/lib/native/bridge";

type FileSaverPlugin = {
  save(options: { name: string; mimeType: string; data: string }): Promise<void>;
};

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

export async function saveFileNatively(url: string, name: string): Promise<boolean> {
  const loaded = await loadNativePlugin<FileSaverPlugin>("FileSaver");
  if (!loaded) return false;
  const blob = await (await fetch(url)).blob();
  await loaded.plugin.save({ name, mimeType: blob.type || "application/octet-stream", data: await toBase64(blob) });
  return true;
}
