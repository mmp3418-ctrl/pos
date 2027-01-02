"use client";

import { useEffect, useRef } from "react";

import { useShell } from "@/components/shell/ShellProvider";
import { agentOrigin } from "@/lib/hardware/usb-detect";
import { emptyScanBuffer, ingestScanKey, isEditableTarget } from "@/lib/hardware/scanner-capture";
import { getScanTarget, publishScan } from "@/lib/hardware/scan-bus";
import { readStoreSettings, SETTINGS_EVENT } from "@/lib/settings/storage";
import type { ScannerCaptureMode } from "@/lib/settings/types";
import type { PageKey } from "@/lib/settings/permissions";

const AGENT_POLL_MS = 1_200;
const AGENT_TIMEOUT_MS = 1_500;
const AGENT_PATHS = ["/scan", "/barcode", "/last-scan"];

function readScannerConfig(): { enabled: boolean; mode: ScannerCaptureMode; bridgeUrl: string } {
  const hardware = readStoreSettings().hardware;
  return {
    enabled: hardware.barcode_scanner.enabled,
    mode: hardware.scanner_mode,
    bridgeUrl: hardware.barcode_scanner.bridge_url || hardware.invoice_printer.bridge_url,
  };
}

function asScanCode(payload: unknown): string {
  if (typeof payload === "string") {
    return payload.trim();
  }
  if (!payload || typeof payload !== "object") {
    return "";
  }
  const row = payload as Record<string, unknown>;
  const nested = row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : row;
  const value = nested.code ?? nested.barcode ?? nested.scan ?? nested.text ?? nested.value ?? nested.last_scan;
  return typeof value === "string" ? value.trim() : "";
}

export function BarcodeCapture({ page }: { page?: PageKey | "dashboard" }) {
  const shell = useShell();
  const queryRef = useRef(shell.query);
  const setQueryRef = useRef(shell.setQuery);
  queryRef.current = shell.query;
  setQueryRef.current = shell.setQuery;

  useEffect(() => {
    let cancelled = false;
    let buffer = emptyScanBuffer();
    let mode: ScannerCaptureMode = "hid_keyboard";
    let enabled = true;
    let bridgeUrl = "";
    let lastAgentCode = "";
    let serialAbort: AbortController | null = null;
    let agentTimer = 0;

    function applyConfig() {
      const next = readScannerConfig();
      enabled = next.enabled;
      mode = next.mode;
      bridgeUrl = next.bridgeUrl;
      restartModeListeners();
    }

    function routeScan(code: string, source: string) {
      const published = publishScan(code, source);
      if (!published) {
        return;
      }
      if (page === "pos") {
        if (queryRef.current === published.code || queryRef.current.endsWith(published.code)) {
          setQueryRef.current("");
        }
        return;
      }
      if (page === "products" && getScanTarget() === "product-form") {
        return;
      }
      if (page === "products" || page === "sales") {
        setQueryRef.current(published.code);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!enabled || mode !== "hid_keyboard" || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const next = ingestScanKey(buffer, event.key, Date.now(), isEditableTarget(event.target));
      buffer = next.buffer;
      if (next.consume) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (next.emit) {
        routeScan(next.emit, "hid_keyboard");
      }
    }

    async function listenSerial(signal: AbortSignal) {
      const serial = (navigator as Navigator & { serial?: { getPorts?: () => Promise<Array<SerialPortLike>> } }).serial;
      if (!serial?.getPorts) {
        return;
      }
      try {
        const ports = await serial.getPorts();
        await Promise.all(ports.map((port) => readSerialPort(port, signal, (code) => routeScan(code, "serial_com"))));
      } catch {
        /* permissioned list only */
      }
    }

    async function pollAgent() {
      if (!enabled || mode !== "agent_usb" || cancelled) {
        return;
      }
      const origin = agentOrigin(bridgeUrl);
      for (const path of AGENT_PATHS) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
        try {
          const response = await fetch(`${origin}${path}`, { method: "GET", signal: controller.signal, cache: "no-store" });
          if (!response.ok) {
            continue;
          }
          const code = asScanCode(await response.json());
          if (code && code !== lastAgentCode) {
            lastAgentCode = code;
            routeScan(code, "agent_usb");
            break;
          }
        } catch {
          /* agent optional */
        } finally {
          window.clearTimeout(timer);
        }
      }
    }

    function restartModeListeners() {
      serialAbort?.abort();
      serialAbort = null;
      if (agentTimer) {
        window.clearInterval(agentTimer);
        agentTimer = 0;
      }
      if (!enabled || cancelled) {
        return;
      }
      if (mode === "serial_com") {
        serialAbort = new AbortController();
        void listenSerial(serialAbort.signal);
      }
      if (mode === "agent_usb") {
        void pollAgent();
        agentTimer = window.setInterval(() => void pollAgent(), AGENT_POLL_MS);
      }
    }

    applyConfig();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener(SETTINGS_EVENT, applyConfig);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener(SETTINGS_EVENT, applyConfig);
      serialAbort?.abort();
      if (agentTimer) {
        window.clearInterval(agentTimer);
      }
    };
  }, [page]);

  return null;
}

type SerialPortLike = {
  readable?: ReadableStream<Uint8Array> | null;
  open?: (options: { baudRate: number }) => Promise<void>;
  close?: () => Promise<void>;
};

async function readSerialPort(port: SerialPortLike, signal: AbortSignal, onCode: (code: string) => void) {
  try {
    await port.open?.({ baudRate: 9600 });
  } catch {
    return;
  }
  const reader = port.readable?.getReader();
  if (!reader) {
    try {
      await port.close?.();
    } catch {
      /* already closed */
    }
    return;
  }
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const result = await reader.read();
      if (result.done) {
        break;
      }
      buffer += decoder.decode(result.value, { stream: true }).split("\r\n").join("\n").split("\r").join("\n");
      const parts = buffer.split("\n");
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        const code = part.trim();
        if (code) {
          onCode(code);
        }
      }
    }
  } catch {
    /* port unplugged */
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await port.close?.();
    } catch {
      /* ignore */
    }
  }
}
