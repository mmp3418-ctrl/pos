import { printerStatusLabel, type PrinterLinkStatus } from "@/lib/settings/hardware-status";

export function PrinterStatusBadge({ status }: { status: PrinterLinkStatus }) {
  const tone =
    status === "connected" ? "badge-success" : status === "disconnected" ? "badge-danger" : "badge-warning";
  return (
    <span className={`status-badge ${tone}`} role="status">
      {printerStatusLabel(status)}
    </span>
  );
}
