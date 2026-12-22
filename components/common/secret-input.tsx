"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inputClass } from "@/components/common/form-field";

type SecretInputProps = Omit<React.ComponentProps<typeof Input>, "type" | "value"> & {
  id: string;
  value?: React.ComponentProps<typeof Input>["value"];
  label: string;
  copyable?: boolean;
  mono?: boolean;
};

export function SecretInput({ id, value, label, copyable = false, mono = false, className, disabled, ...props }: SecretInputProps) {
  const [shown, setShown] = useState(false);
  const { copied, copy } = useCopy();
  const name = label.toLowerCase();
  const canCopy = copyable && Boolean(value);

  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        className={cn(inputClass, canCopy ? "pr-22 md:pr-17" : "pr-11 md:pr-9", mono && "font-mono tabular-nums", className)}
        {...props}
        disabled={disabled}
        type={shown && !disabled ? "text" : "password"}
      />
      <div className="absolute inset-y-0 right-0.5 flex items-center">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-pressed={shown}
          aria-controls={id}
          onMouseDown={(event) => event.preventDefault()}
          aria-label={shown ? `Hide ${name}` : `Show ${name}`}
          onClick={() => setShown((current) => !current)}
          className="size-11 text-muted-foreground hover:text-foreground active:not-aria-[haspopup]:translate-y-0 md:size-8"
        >
          {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </Button>
        {canCopy && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={`Copy ${name}`}
            onClick={() => copy(String(value), label)}
            className={cn("size-11 text-muted-foreground hover:text-foreground md:size-8", copied && "text-success hover:text-success")}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        )}
      </div>
    </div>
  );
}
