"use client";

import { useEffect, useRef, useState } from "react";

import { startCameraScanner } from "@/lib/hardware/barcodeScanner";

type CameraScanSheetProps = {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
};

export function CameraScanSheet({ open, onClose, onScan }: CameraScanSheetProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !videoRef.current) {
      return;
    }

    let stop: (() => void) | undefined;
    let cancelled = false;

    void startCameraScanner(videoRef.current, onScan).then((session) => {
      if (cancelled) {
        session.stop();
        return;
      }
      stop = session.stop;
      setMessage(session.result.ok ? null : session.result.message);
    });

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [onScan, open]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center">
      <div className="max-h-[min(90dvh,36rem)] w-full max-w-lg overflow-y-auto app-card">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">مسح بالكاميرا</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm"
          >
            إغلاق
          </button>
        </div>
        <video
          ref={videoRef}
          muted
          playsInline
          className="aspect-video w-full rounded-md bg-black object-cover"
        />
        {message ? (
          <p role="status" className="mt-3 text-sm text-foreground font-medium">
            {message}
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted">وجّه الكاميرا نحو الباركود أو رمز QR.</p>
        )}
      </div>
    </div>
  );
}
