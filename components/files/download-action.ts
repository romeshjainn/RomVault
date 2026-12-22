import { toast } from "sonner";
import type { DocumentFile } from "@/lib/types";
import { saveObjectUrl } from "@/components/files/save-file";
import { transferLabel } from "@/components/files/transfer-label";
import type { FilePreview } from "@/components/files/use-file-preview";

export type DownloadAction = {
  disabled: boolean;
  busy: boolean;
  label: string;
  run: () => void;
};

const noop = () => undefined;

export function downloadActionFor(file: DocumentFile, preview: FilePreview): DownloadAction {
  const { state, stored, locked, retry } = preview;
  if (!stored) return { disabled: true, busy: false, label: `${file.name} is unavailable`, run: noop };
  if (locked) return { disabled: true, busy: false, label: "Unlock your vault to download", run: noop };
  if (state.status === "ready") {
    return {
      disabled: false,
      busy: false,
      label: `Download ${file.name}`,
      run: () => {
        void saveObjectUrl(state.url, file.name).then((saved) => saved && toast.success(`Saved ${file.name}`));
      },
    };
  }
  if (state.status === "error") {
    return { disabled: !state.error.retryable, busy: false, label: `Retry loading ${file.name}`, run: retry };
  }
  const progress = state.status === "loading" ? state.progress : null;
  return { disabled: true, busy: true, label: transferLabel(progress), run: noop };
}
