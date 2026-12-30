export function generateBarcode(prefix: string): string {
  const safePrefix = prefix.replace(/[^0-9A-Z]/gi, "").toUpperCase() || "200";
  const stamp = Date.now().toString().slice(-8);
  const random = Math.floor(Math.random() * 90 + 10).toString();
  return `${safePrefix}${stamp}${random}`.slice(0, 16);
}
