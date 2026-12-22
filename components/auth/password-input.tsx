import { SecretInput } from "@/components/common/secret-input";

type PasswordInputProps = Omit<React.ComponentProps<typeof SecretInput>, "id" | "label" | "copyable"> & {
  id: string;
  error?: string;
};

export function PasswordInput({ id, error, ...props }: PasswordInputProps) {
  return (
    <SecretInput
      id={id}
      label="Password"
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      {...props}
    />
  );
}
