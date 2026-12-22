"use client";

import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePrivacyMask } from "@/components/common/use-privacy-mask";

export function PrivacyToggle() {
  const [masked, toggleMask] = usePrivacyMask();

  const toggle = () => {
    toggleMask();
    toast(masked ? "Sensitive values shown until Vault locks" : "Sensitive values hidden");
  };

  return (
    <Button
      variant="ghost"
      aria-pressed={masked}
      aria-label={masked ? "Show sensitive values" : "Hide sensitive values"}
      onClick={toggle}
      className="size-11 text-muted-foreground hover:text-foreground aria-pressed:text-primary md:size-10"
    >
      {masked ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
    </Button>
  );
}
