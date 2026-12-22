export function RetryAnnouncement({ seconds }: { seconds: number }) {
  const rounded = seconds > 10 ? Math.ceil(seconds / 10) * 10 : 10;
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {seconds > 0 ? `Too many attempts. You can unlock again in ${seconds > 10 ? `about ${rounded}` : "a few"} seconds.` : ""}
    </p>
  );
}
