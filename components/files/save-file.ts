import { toast } from "sonner";
import { saveFileNatively } from "@/lib/native/file-saver";
import { isNativeAndroid } from "@/lib/sms/native";

function saveWithAnchor(url: string, fileName: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

export async function saveObjectUrl(url: string, fileName: string): Promise<boolean> {
  if (!isNativeAndroid()) {
    saveWithAnchor(url, fileName);
    return true;
  }
  try {
    if (!(await saveFileNatively(url, fileName))) saveWithAnchor(url, fileName);
    return true;
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    toast.error(`Couldn't save ${fileName}`, {
      description:
        code === "unsupported"
          ? "Saving files needs Android 10 or newer."
          : code === "invalid"
            ? "This file is too large to save on the phone. Use Vault on a computer."
            : "Check the free space on your phone, then try again.",
    });
    return false;
  }
}
