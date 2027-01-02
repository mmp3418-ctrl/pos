"use client";

import type { ReactNode } from "react";

import { PrinterStatusBadge } from "@/components/hardware/PrinterStatusBadge";
import { SETTINGS_FIELD } from "@/components/settings/field";
import type { DeviceLinkStatus, DeviceProfile, DeviceTransport } from "@/lib/settings/types";
import { formatBluetoothSummary, formatUsbSummary } from "@/lib/settings/web-device";

const TRANSPORTS: Array<{ id: DeviceTransport; label: string }> = [
  { id: "usb", label: "USB" },
  { id: "bluetooth", label: "Bluetooth" },
  { id: "bridge", label: "جسر محلي (Bridge)" },
  { id: "browser", label: "طباعة المتصفح" },
];

export function DeviceCard({
  id,
  title,
  description,
  enableLabel,
  status,
  profile,
  extra,
  pairing,
  testing,
  onNameChange,
  onNameBlur,
  onEnabledChange,
  onTransportChange,
  onBridgeUrlChange,
  onBridgeBlur,
  onPairUsb,
  onPairBluetooth,
  onTest,
}: {
  title: string;
  description: string;
  enableLabel: string;
  profile: DeviceProfile;
  extra?: ReactNode;
  id: string;
  status: DeviceLinkStatus;
  pairing: boolean;
  testing: boolean;
  onNameChange: (value: string) => void;
  onNameBlur: () => void;
  onEnabledChange: (value: boolean) => void;
  onTransportChange: (value: DeviceTransport) => void;
  onBridgeUrlChange: (value: string) => void;
  onBridgeBlur: () => void;
  onPairUsb: () => void;
  onPairBluetooth: () => void;
  onTest: () => void;
}) {
  const busy = pairing || testing;
  const testLabel = profile.transport === "bridge" || profile.transport === "browser" ? "طباعة اختبار" : "اختبار الاتصال";

  return (
    <article className="surface-card grid gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold leading-7">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-[var(--muted)]">{description}</p>
        </div>
        <PrinterStatusBadge status={status} />
      </div>
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">اسم الجهاز</span>
        <input
          value={profile.name}
          onChange={(event) => onNameChange(event.target.value)}
          onBlur={onNameBlur}
          className={SETTINGS_FIELD}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={profile.enabled} onChange={(event) => onEnabledChange(event.target.checked)} />
        {enableLabel}
      </label>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">وضع الاتصال</legend>
        <div className="flex flex-wrap gap-2">
          {TRANSPORTS.map((item) => {
            const active = profile.transport === item.id;
            return (
              <label
                key={item.id}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[0.85rem] border px-3 text-sm font-medium ${
                  active ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--ink)]" : "border-[var(--border)] bg-[var(--card)]"
                }`}
              >
                <input
                  type="radio"
                  name={`transport-${id}`}
                  value={item.id}
                  checked={active}
                  onChange={() => onTransportChange(item.id)}
                />
                {item.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {profile.transport === "usb" ? (
        <div className="grid gap-2">
          <p className="text-sm leading-6 text-[var(--ink)]">{formatUsbSummary(profile.usb)}</p>
          <button type="button" className="btn-pos w-fit" disabled={busy || !profile.enabled} onClick={onPairUsb}>
            {pairing ? "جارٍ الربط..." : "ربط عبر USB"}
          </button>
        </div>
      ) : null}
      {profile.transport === "bluetooth" ? (
        <div className="grid gap-2">
          <p className="text-sm leading-6 text-[var(--ink)]">{formatBluetoothSummary(profile.bluetooth)}</p>
          <button type="button" className="btn-pos w-fit" disabled={busy || !profile.enabled} onClick={onPairBluetooth}>
            {pairing ? "جارٍ الربط..." : "ربط عبر Bluetooth"}
          </button>
        </div>
      ) : null}
      {profile.transport === "bridge" ? (
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">عنوان الجسر المحلي</span>
          <input
            value={profile.bridge_url}
            onChange={(event) => onBridgeUrlChange(event.target.value)}
            onBlur={onBridgeBlur}
            className={SETTINGS_FIELD}
            placeholder="http://127.0.0.1:18080/print"
            dir="ltr"
          />
        </label>
      ) : null}
      {profile.transport === "browser" ? (
        <p className="text-sm leading-6 text-[var(--muted)]">
          يستخدم حوار الطباعة في المتصفح. لا يؤكد الطابعة الفعلية إلا بعد إكمال المعاينة.
        </p>
      ) : null}
      {extra}
      {profile.last_error ? <p className="text-sm leading-6 text-[var(--danger)]">{profile.last_error}</p> : null}
      <button type="button" className="btn-pos-primary w-fit" disabled={busy || !profile.enabled} onClick={onTest}>
        {testing ? "جارٍ الاختبار..." : testLabel}
      </button>
    </article>
  );
}
