import { instanceScoped } from "@/lib/instance";
import { kvSet } from "@/lib/offline-db";

export const PRINT_AGENT_STORAGE_KEY = instanceScoped("manzuma.print-agent.v1");
export const DEFAULT_PRINT_AGENT_URL = "http://127.0.0.1:17890";

export type PrintAgentSettings = {
  url: string;
  qz: boolean;
};

const fallback = (): PrintAgentSettings => ({ url: DEFAULT_PRINT_AGENT_URL, qz: true });

export function loadPrintAgentSettings(): PrintAgentSettings {
  if (typeof window === "undefined") {
    return fallback();
  }
  try {
    const raw = window.localStorage.getItem(PRINT_AGENT_STORAGE_KEY);
    if (!raw) {
      return fallback();
    }
    const parsed = JSON.parse(raw) as Partial<PrintAgentSettings>;
    return {
      url: typeof parsed.url === "string" && parsed.url.trim() ? parsed.url.trim().replace(/\/$/, "") : DEFAULT_PRINT_AGENT_URL,
      qz: parsed.qz !== false,
    };
  } catch (error) {
    console.warn("print agent settings unreadable", error);
    return fallback();
  }
}

export function savePrintAgentSettings(settings: PrintAgentSettings): void {
  if (typeof window === "undefined") {
    return;
  }
  const next = {
    url: settings.url.trim().replace(/\/$/, "") || DEFAULT_PRINT_AGENT_URL,
    qz: settings.qz,
  };
  window.localStorage.setItem(PRINT_AGENT_STORAGE_KEY, JSON.stringify(next));
  void kvSet("print.agent", next);
}

export async function probePrintAgent(url = loadPrintAgentSettings().url): Promise<boolean> {
  try {
    const response = await fetch(`${url}/health`, { method: "GET", signal: AbortSignal.timeout(600) });
    return response.ok;
  } catch (cause) {
    console.warn("print agent health check failed", cause);
    return false;
  }
}

export async function sendToPrintAgent(payload: {
  profile: "thermal_80mm";
  lines: string[];
  escpos_base64: string;
  invoice_number: string;
}): Promise<boolean> {
  const { url } = loadPrintAgentSettings();
  try {
    const response = await fetch(`${url}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch (cause) {
    console.warn("print agent send failed", cause);
    return false;
  }
}
