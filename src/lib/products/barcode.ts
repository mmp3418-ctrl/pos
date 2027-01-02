import type { BarcodeSource } from "@/lib/products/types";

export type { BarcodeSource };

const EAN13_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN13_G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN13_R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const EAN13_PARITY = ["AAAAAA", "AABABB", "AABBAB", "AABBBA", "ABAABB", "ABBAAB", "ABBBAA", "ABABAB", "ABABBA", "ABBABA"];

const CODE39: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  A: "wnnnnwnnw",
  B: "nnwnnwnnw",
  C: "wnwnnwnnn",
  D: "nnnnwwnnw",
  E: "wnnnwwnnn",
  F: "nnwnwwnnn",
  G: "nnnnnwwnw",
  H: "wnnnnwwnn",
  I: "nnwnnwwnn",
  J: "nnnnwwwnn",
  K: "wnnnnnnww",
  L: "nnwnnnnww",
  M: "wnwnnnnwn",
  N: "nnnnwnnww",
  O: "wnnnwnnwn",
  P: "nnwnwnnwn",
  Q: "nnnnnnwww",
  R: "wnnnnnwwn",
  S: "nnwnnnwwn",
  T: "nnnnwnwwn",
  U: "wwnnnnnnw",
  V: "nwwnnnnnw",
  W: "wwwnnnnnn",
  X: "nwnnwnnnw",
  Y: "wwnnwnnnn",
  Z: "nwwnwnnnn",
  "-": "nwnnnnwnw",
  ".": "wwnnnnwnn",
  " ": "nwwnnnwnn",
  $: "nwnwnwnnn",
  "/": "nwnwnnnwn",
  "+": "nwnnnwnwn",
  "%": "nnnwnwnwn",
  "*": "nwnnwnwnn",
};

export function normalizeBarcode(value: string): string {
  return value.replace(/[\r\n\t]+/g, "").replace(/\s+/g, " ").trim();
}

export function asBarcodeSource(value: unknown, fallback: BarcodeSource | null = null): BarcodeSource | null {
  return value === "generated" || value === "scanned" || value === "manual" ? value : fallback;
}

export function ean13CheckDigit(body: string): string {
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    const digit = Number(body[index] ?? "0");
    sum += index % 2 === 0 ? digit : digit * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isEan13(value: string): boolean {
  if (!/^\d{13}$/.test(value)) {
    return false;
  }
  return ean13CheckDigit(value.slice(0, 12)) === value[12];
}

function randomDigits(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => String(byte % 10)).join("");
}

export function generateLocalEan13(used: Iterable<string> = []): string {
  const taken = new Set(used);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const stamp = String(Date.now() + attempt).slice(-8);
    const body = `20${stamp}${randomDigits(2)}`.slice(0, 12);
    const code = `${body}${ean13CheckDigit(body)}`;
    if (!taken.has(code)) {
      return code;
    }
  }
  const fallback = `20${randomDigits(10)}`;
  return `${fallback}${ean13CheckDigit(fallback)}`;
}

export function extractGeneratedBarcode(payload: unknown): string {
  if (typeof payload === "string" || typeof payload === "number") {
    return normalizeBarcode(String(payload));
  }
  if (Array.isArray(payload)) {
    return extractGeneratedBarcode(payload[0]);
  }
  if (!payload || typeof payload !== "object") {
    return "";
  }
  const body = payload as Record<string, unknown>;
  const nested = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : body;
  const value = nested.barcode ?? nested.code ?? nested.ean13 ?? nested.ean ?? nested.value ?? nested.barcode_value;
  return typeof value === "string" || typeof value === "number" ? normalizeBarcode(String(value)) : "";
}

export function barcodeModules(value: string): number[] {
  const code = normalizeBarcode(value);
  if (!code) {
    return [];
  }
  if (isEan13(code)) {
    return ean13Modules(code);
  }
  return code39Modules(code);
}

function ean13Modules(code: string): number[] {
  const modules: number[] = [];
  const push = (pattern: string) => {
    for (const bit of pattern) {
      modules.push(bit === "1" ? 1 : 0);
    }
  };
  push("00000000000");
  push("101");
  const parity = EAN13_PARITY[Number(code[0])] ?? "AAAAAA";
  for (let index = 0; index < 6; index += 1) {
    const digit = Number(code[index + 1]);
    push((parity[index] === "A" ? EAN13_L : EAN13_G)[digit] ?? EAN13_L[0]);
  }
  push("01010");
  for (let index = 7; index < 13; index += 1) {
    push(EAN13_R[Number(code[index])] ?? EAN13_R[0]);
  }
  push("101");
  push("0000000");
  return modules;
}

function code39Modules(value: string): number[] {
  const text = `*${value.toUpperCase().replace(/[^0-9A-Z. $/+%/-]/g, "-")}*`;
  const modules: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const char of text) {
    const pattern = CODE39[char] ?? CODE39["-"];
    for (const mark of pattern) {
      const width = mark === "w" ? 3 : 1;
      const fill = modules.length % 2 === 0 ? 1 : 0;
      for (let index = 0; index < width; index += 1) {
        modules.push(fill);
      }
    }
    modules.push(0);
  }
  return [...modules, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}
