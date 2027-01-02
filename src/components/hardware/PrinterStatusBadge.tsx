import { printerStatusLabel, type PrinterLinkStatus } from "@/lib/settings/hardware-status";

export function PrinterStatusBadge({ status }: { status: PrinterLinkStatus }) {
  const tone =
    status === "verified"
      ? "badge-success"
      : status === "disconnected"
        ? "badge-danger"
        : status === "unsupported"
          ? "badge-warning"
          : "badge-warning";
  return (
    <span className={`status-badge ${tone}`} role="status">
      {printerStatusLabel(status)}
    </span>
  );
}
