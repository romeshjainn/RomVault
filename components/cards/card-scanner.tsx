"use client";

import { useEffect, useRef, useState } from "react";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { CardScanEngine } from "@/lib/card-scan/engine";
import type { CardScan } from "@/lib/card-scan/parse";
import { Button } from "@/components/ui/button";
import { CardScannerPanel } from "@/components/cards/card-scanner-panel";

type CardScannerProps = {
  onScan: (scan: CardScan) => void;
};

export function CardScanner({ onScan }: CardScannerProps) {
  const engineRef = useRef<CardScanEngine | null>(null);
  const [engine, setEngine] = useState<CardScanEngine | null>(null);

  useEffect(() => {
    return () => {
      engineRef.current?.close();
      engineRef.current = null;
    };
  }, []);

  function start() {
    engineRef.current ??= new CardScanEngine();
    setEngine(engineRef.current);
  }

  function retry() {
    engineRef.current?.close();
    engineRef.current = new CardScanEngine();
    setEngine(engineRef.current);
  }

  if (!engine) {
    return (
      <Button type="button" variant="outline" className="h-11 w-full" onClick={start}>
        <ScanLine className="size-4 text-muted-foreground" aria-hidden />
        Scan card
      </Button>
    );
  }

  return (
    <CardScannerPanel
      key={engine.id}
      engine={engine}
      onScan={(scan) => {
        setEngine(null);
        onScan(scan);
        toast(scan.expiry ? "Card scanned" : "Card number scanned", {
          description: scan.expiry ? "Check the details before saving." : "Add the expiry, and check the number before saving.",
        });
      }}
      onCancel={() => setEngine(null)}
      onRetry={retry}
    />
  );
}
