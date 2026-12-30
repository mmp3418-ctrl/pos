"use client";

import { useState } from "react";

import { capabilityBadges } from "@/lib/hardware/capabilities";
import { openCashDrawer } from "@/lib/hardware/cashDrawer";
import {
  forgetConnectedRole,
  pairHardwareRole,
} from "@/lib/hardware/pairing";
import { persistHardwareConfig } from "@/lib/hardware/persist";
import { printBarcodeLabel, printLargeDocument, printThermalReceipt } from "@/lib/hardware/printerManager";
import { simulateBarcodeScan } from "@/lib/hardware/barcodeScanner";
import {
  forgetHardwareRole,
  loadHardwareLog,
  updateHardwareRole,
} from "@/lib/hardware/storage";
import type { HardwareRole, HardwareTransport } from "@/lib/hardware/types";
import { HARDWARE_ROLES, HARDWARE_TRANSPORTS } from "@/lib/hardware/types";
import { createClient } from "@/lib/supabase/client";
import { useHardware } from "@/providers/HardwareProvider";

const ROLE_LABELS: Record<HardwareRole, string> = {
  thermal_80mm: "طابعة حرارية",
  label_printer: "طابعة ملصقات",
  large_a4: "طابعة المستندات",
  cash_drawer: "درج النقد",
  barcode_scanner: "قارئ الباركود",
};

const TRANSPORT_LABELS: Record<HardwareTransport, string> = {
  usb: "منفذ مباشر",
  bluetooth: "بلوتوث",
  serial: "منفذ تسلسلي",
  browser: "المتصفح",
};

export function HardwareSettingsTab() {
  const { registry, capabilities, refresh } = useHardware();
  const [message, setMessage] = useState<string | null>(null);
  const [pendingRole, setPendingRole] = useState<HardwareRole | null>(null);
  const badges = capabilityBadges(capabilities);
  const log = loadHardwareLog();

  async function handlePair(role: HardwareRole) {
    setPendingRole(role);
    const result = await pairHardwareRole(role, registry[role].transport);
    await persistHardwareConfig(createClient());
    setPendingRole(null);
    setMessage(result.message);
    refresh();
  }

  async function handleForget(role: HardwareRole) {
    forgetConnectedRole(role);
    forgetHardwareRole(role);
    await persistHardwareConfig(createClient());
    setMessage("تم إلغاء ربط الجهاز.");
    refresh();
  }

  async function handleTest(role: HardwareRole) {
    setPendingRole(role);
    if (role === "thermal_80mm") {
      const result = await printThermalReceipt(["اختبار طابعة حرارية", "منظومة"]);
      setMessage(result.message);
    } else if (role === "label_printer") {
      const result = await printBarcodeLabel({
        name: "صنف تجريبي",
        barcode: "1234567890123",
        priceLabel: "1.000",
      });
      setMessage(result.message);
    } else if (role === "large_a4") {
      const result = await printLargeDocument();
      setMessage(result.message);
    } else if (role === "cash_drawer") {
      const result = await openCashDrawer();
      setMessage(result.message);
    } else {
      simulateBarcodeScan("1234567890123");
      setMessage("تم محاكاة مسح باركود. افتح نقطة البيع إذا لم يظهر أثر.");
    }
    setPendingRole(null);
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-foreground">إعدادات الأجهزة والطابعات</h2>
        <p className="text-sm text-muted">
          اربط الطابعات والدرج والقارئ، واحفظ النقل المفضل على هذا الجهاز. إن غاب دعم المتصفح يُستخدم المسار الاحتياطي.
        </p>
      </div>

      <ul className="app-card space-y-2 text-sm">
        {badges.map((badge) => (
          <li key={badge.id} className="flex items-center justify-between gap-3">
            <span>{badge.label}</span>
            <span className="text-muted">{badge.available ? "متاح" : "غير متاح"}</span>
          </li>
        ))}
      </ul>

      <div className="grid gap-3">
        {HARDWARE_ROLES.map((role) => (
          <article key={role} className="app-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">{ROLE_LABELS[role]}</h3>
                <p className="text-sm text-muted">
                  {registry[role].device
                    ? `${registry[role].device.name} · ${registry[role].device.id}`
                    : "لا يوجد جهاز مربوط"}
                </p>
              </div>
              <label className="space-y-1 text-sm">
                <span className="font-medium">النقل</span>
                <select
                  value={registry[role].transport}
                  onChange={(event) => {
                    updateHardwareRole(role, {
                      transport: event.target.value as HardwareTransport,
                      device: registry[role].device,
                    });
                    refresh();
                  }}
                  className="app-field"
                >
                  {HARDWARE_TRANSPORTS.map((transport) => (
                    <option key={transport} value={transport}>
                      {TRANSPORT_LABELS[transport]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pendingRole === role}
                onClick={() => {
                  void handlePair(role);
                }}
                className="min-h-11 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                اقتران
              </button>
              <button
                type="button"
                disabled={pendingRole === role}
                onClick={() => {
                  void handleTest(role);
                }}
                className="min-h-11 rounded-md border border-border px-3 text-sm disabled:opacity-60"
              >
                اختبار
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleForget(role);
                }}
                className="min-h-11 rounded-md border border-border px-3 text-sm"
              >
                نسيان الجهاز
              </button>
            </div>
          </article>
        ))}
      </div>

      {message ? (
        <p role="status" className="text-sm text-foreground">
          {message}
        </p>
      ) : null}

      {log.length > 0 ? (
        <div className="app-card">
          <h3 className="text-sm font-semibold">سجل الأجهزة</h3>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {log.slice(0, 6).map((entry) => (
              <li key={`${entry.at}-${entry.message}`}>{entry.message}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
