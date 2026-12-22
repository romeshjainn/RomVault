"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, LockKeyhole } from "lucide-react";
import { SHARE_PASSWORD_MAX_LENGTH } from "@/lib/sharing/constants";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/common/form-field";
import { PasswordInput } from "@/components/auth/password-input";

type SharePasswordFormProps = {
  pending: boolean;
  error?: string;
  onSubmit: (password: string) => void;
};

export function SharePasswordForm({ pending, error, onSubmit }: SharePasswordFormProps) {
  const [password, setPassword] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!error || pending) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [error, pending]);

  return (
    <section aria-labelledby="share-password-title" className="mx-auto w-full max-w-sm rounded-xl border bg-card p-5 shadow-card md:p-6">
      <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <LockKeyhole className="size-5" aria-hidden />
      </span>
      <h1 id="share-password-title" className="text-xl font-semibold tracking-tight">
        Enter the password
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground">The sender protected these documents with a password. Ask them for it if you don&apos;t have it.</p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (password && !pending) onSubmit(password);
        }}
      >
        <FormField id="share-password" label="Password" error={error}>
          <PasswordInput
            ref={inputRef}
            id="share-password"
            name="password"
            autoComplete="off"
            autoFocus
            required
            maxLength={SHARE_PASSWORD_MAX_LENGTH}
            value={password}
            error={error}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <Button type="submit" className="h-11 w-full md:h-9" disabled={pending || password.length === 0}>
          {pending ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : null}
          {pending ? "Checking…" : "Open documents"}
        </Button>
      </form>
    </section>
  );
}
