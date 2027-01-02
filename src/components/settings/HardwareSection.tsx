"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { HardwareStatusStrip } from "@/components/hardware/HardwareStatusStrip";
import { DeviceCard } from "@/components/settings/DeviceCard";
import {
  isTransportUnsupported,
  KIND_TO_KEY,
  probePrinters,
  resolveDeviceStatus,
  testDeviceConnection,
  type PrinterKind,
} from "@/lib/settings/hardware-status";
import type { DeviceProfile, DeviceTransport, HardwareDeviceKey, HardwareSettings, StoreSettings } from "@/lib/settings/types";
import { BROWSER_UNSUPPORTED_AR, reconnectBluetooth, reconnectUsb, requestBluetoothDevice, requestUsbDevice } from "@/lib/settings/web-device";

const DEVICE_CARDS: Array<{
  key: HardwareDeviceKey;
  kind: PrinterKind;
  title: string;
  description: string;
  enableLabel: string;
}> = [
  {
    key: "invoice_printer",
    kind: "invoice",
    title: "طابعة الفواتير",
    description: "طابعة حرارية 80مم للإيصالات اليومية.",
    enableLabel: "تفعيل طابعة الفواتير",
  },
  {
    key: "label_printer",
    kind: "label",
    title: "طابعة الملصقات",
    description: "طابعة ملصقات مثل Xprinter XP-246B عبر USB أو Bluetooth أو الجسر المحلي.",
    enableLabel: "تفعيل طابعة الملصقات",
  },
  {
    key: "barcode_scanner",
    kind: "scanner",
    title: "ماسح الباركود",
    description: "ماسح USB أو Bluetooth. بعض الماسحات تعمل كلوحة مفاتيح ولا تحتاج ربط WebUSB.",
    enableLabel: "تفعيل الماسح",
  },
  {
    key: "cash_drawer",
    kind: "drawer",
    title: "درج النقود",
    description: "درج نقدي يُفتح عبر USB أو الجسر المحلي عند البيع نقداً.",
    enableLabel: "تفعيل درج النقود",
  },
];

function stamp(profile: DeviceProfile, status: DeviceProfile["last_status"], error: string | null, extra: Partial<DeviceProfile> = {}): DeviceProfile {
  return {
    ...profile,
    ...extra,
    last_status: status,
    last_error: error,
    last_checked_at: new Date().toISOString(),
  };
}

function withTransport(profile: DeviceProfile, transport: DeviceTransport, kind: PrinterKind): DeviceProfile {
  const unsupported = isTransportUnsupported(transport, kind);
  return stamp(profile, unsupported ? "unsupported" : "pending", unsupported ? BROWSER_UNSUPPORTED_AR : null, { transport });
}

export function HardwareSection({
  settings,
  pending,
  onSave,
}: {
  settings: StoreSettings;
  pending: boolean;
  onSave: (next: StoreSettings) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(settings.hardware);
  const [busy, setBusy] = useState(false);
  const [pairing, setPairing] = useState<HardwareDeviceKey | null>(null);
  const [testing, setTesting] = useState<PrinterKind | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const lock = useRef(false);
  const reconnecting = useRef<string | null>(null);

  useEffect(() => {
    setDraft(settings.hardware);
  }, [settings]);

  useEffect(() => {
    void probePrinters(settings);
  }, [settings]);

  useEffect(() => {
    const stampKey = settings.updated_at;
    if (reconnecting.current === stampKey) {
      return;
    }
    reconnecting.current = stampKey;
    void (async () => {
      let next = settings.hardware;
      let changed = false;
      for (const item of DEVICE_CARDS) {
        const profile = next[item.key];
        if (!profile.enabled) {
          continue;
        }
        if (profile.transport === "usb") {
          const result = await reconnectUsb(profile.usb);
          if ("unsupported" in result) {
            if (profile.last_status !== "unsupported") {
              next = patchDevice(next, item.key, stamp(profile, "unsupported", result.message));
              changed = true;
            }
          } else if ("matched" in result) {
            const nextStatus = profile.last_status === "verified" ? "verified" : "pending";
            if (
              profile.last_status !== nextStatus ||
              profile.usb.vendorId !== result.matched.vendorId ||
              profile.usb.productId !== result.matched.productId ||
              profile.usb.productName !== result.matched.productName ||
              profile.usb.serialNumber !== result.matched.serialNumber
            ) {
              next = patchDevice(next, item.key, { ...profile, usb: result.matched, last_status: nextStatus, last_error: null });
              changed = true;
            }
          } else if ("missing" in result && profile.usb.vendorId != null && profile.last_status === "verified") {
            next = patchDevice(next, item.key, stamp(profile, "disconnected", "الجهاز غير متصل."));
            changed = true;
          }
        }
        if (profile.transport === "bluetooth") {
          const result = await reconnectBluetooth(profile.bluetooth);
          if ("unsupported" in result) {
            if (profile.last_status !== "unsupported") {
              next = patchDevice(next, item.key, stamp(profile, "unsupported", result.message));
              changed = true;
            }
          } else if ("matched" in result) {
            const nextStatus = profile.last_status === "verified" ? "verified" : "pending";
            if (
              profile.last_status !== nextStatus ||
              profile.bluetooth.id !== result.matched.id ||
              profile.bluetooth.name !== result.matched.name
            ) {
              next = patchDevice(next, item.key, { ...profile, bluetooth: result.matched, last_status: nextStatus, last_error: null });
              changed = true;
            }
          }
        }
      }
      if (changed) {
        setDraft(next);
      }
    })();
  }, [settings]);

  async function persist(next: HardwareSettings) {
    setDraft(next);
    await onSave({ ...settings, hardware: next });
    void probePrinters({ ...settings, hardware: next });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy || pending) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await persist(draft);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function updateDevice(key: HardwareDeviceKey, profile: DeviceProfile) {
    const next = patchDevice(draft, key, profile);
    setDraft(next);
    return next;
  }

  async function saveDevice(key: HardwareDeviceKey, profile: DeviceProfile) {
    await persist(patchDevice(draft, key, profile));
  }

  async function pairUsb(key: HardwareDeviceKey) {
    setPairing(key);
    setPrintNotice(null);
    try {
      const result = await requestUsbDevice();
      const profile = draft[key];
      if ("unsupported" in result) {
        await saveDevice(key, stamp(profile, "unsupported", result.message));
        setPrintNotice(result.message);
        return;
      }
      if ("cancelled" in result) {
        setPrintNotice("تم إلغاء اختيار جهاز USB.");
        return;
      }
      if ("error" in result) {
        await saveDevice(key, stamp(profile, "disconnected", result.error));
        setPrintNotice(result.error);
        return;
      }
      await saveDevice(key, stamp(profile, "pending", null, { usb: result.usb, transport: "usb" }));
      setPrintNotice("تم حفظ جهاز USB. اضغط اختبار الاتصال للتأكيد.");
    } finally {
      setPairing(null);
    }
  }

  async function pairBluetooth(key: HardwareDeviceKey) {
    setPairing(key);
    setPrintNotice(null);
    try {
      const result = await requestBluetoothDevice();
      const profile = draft[key];
      if ("unsupported" in result) {
        await saveDevice(key, stamp(profile, "unsupported", result.message));
        setPrintNotice(result.message);
        return;
      }
      if ("cancelled" in result) {
        setPrintNotice("تم إلغاء اختيار جهاز Bluetooth.");
        return;
      }
      if ("error" in result) {
        await saveDevice(key, stamp(profile, "disconnected", result.error));
        setPrintNotice(result.error);
        return;
      }
      await saveDevice(key, stamp(profile, "pending", null, { bluetooth: result.bluetooth, transport: "bluetooth" }));
      setPrintNotice("تم حفظ جهاز Bluetooth. اضغط اختبار الاتصال للتأكيد.");
    } finally {
      setPairing(null);
    }
  }

  async function runTest(kind: PrinterKind) {
    setTesting(kind);
    setPrintNotice(null);
    try {
      const result = await testDeviceConnection(kind, { ...settings, hardware: draft });
      const key = KIND_TO_KEY[kind];
      await saveDevice(key, result.profile);
      setPrintNotice(result.notice);
    } finally {
      setTesting(null);
    }
  }

  return (
    <section className="grid gap-4">
      <div className="surface-card p-5">
        <h2 className="text-lg font-semibold">إعدادات الطابعات والأجهزة</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          اربط طابعة الفواتير، طابعة الملصقات، ماسح الباركود، ودرج النقود عبر USB أو Bluetooth أو جسر ويندوز المحلي. يُحفظ الاختيار محلياً ويُرسل تلقائياً دون زر مزامنة.
        </p>
        <div className="mt-4">
          <HardwareStatusStrip />
        </div>
      </div>
      <form className="grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        {DEVICE_CARDS.map((item) => {
          const profile = draft[item.key];
          return (
            <DeviceCard
              key={item.key}
              id={item.key}
              title={item.title}
              description={item.description}
              enableLabel={item.enableLabel}
              status={resolveDeviceStatus(profile, item.kind)}
              profile={profile}
              pairing={pairing === item.key}
              testing={testing === item.kind}
              onNameChange={(value) => updateDevice(item.key, { ...profile, name: value })}
              onNameBlur={() => void saveDevice(item.key, draft[item.key])}
              onEnabledChange={(value) => void saveDevice(item.key, { ...profile, enabled: value })}
              onTransportChange={(value) => void saveDevice(item.key, withTransport(profile, value, item.kind))}
              onBridgeUrlChange={(value) => updateDevice(item.key, { ...profile, bridge_url: value })}
              onBridgeBlur={() => void saveDevice(item.key, draft[item.key])}
              onPairUsb={() => void pairUsb(item.key)}
              onPairBluetooth={() => void pairBluetooth(item.key)}
              onTest={() => void runTest(item.kind)}
              extra={
                item.key === "cash_drawer" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.cash_drawer.open_on_cash_sale}
                      onChange={(event) =>
                        void persist({
                          ...draft,
                          cash_drawer: { ...draft.cash_drawer, open_on_cash_sale: event.target.checked },
                        })
                      }
                    />
                    فتح الدرج عند البيع نقداً
                  </label>
                ) : null
              }
            />
          );
        })}
        <div className="surface-card grid gap-3 p-4">
          <h3 className="text-base font-semibold leading-7">طباعة المتصفح الصامتة</h3>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.silent_print}
              onChange={(event) => void persist({ ...draft, silent_print: event.target.checked })}
            />
            الطباعة الصامتة (بدون حوار عندما يدعم الجسر ذلك)
          </label>
        </div>
        {printNotice ? (
          <p role="status" className="rounded-2xl bg-[var(--success-bg)] px-4 py-3 text-sm leading-6 text-[var(--ink)]">
            {printNotice}
          </p>
        ) : null}
        <button type="submit" className="btn-pos-primary w-fit" disabled={busy || pending}>
          {busy ? "جارٍ الحفظ..." : "حفظ إعدادات الأجهزة"}
        </button>
      </form>
    </section>
  );
}

function patchDevice(hardware: HardwareSettings, key: HardwareDeviceKey, profile: DeviceProfile): HardwareSettings {
  if (key === "cash_drawer") {
    return { ...hardware, cash_drawer: { ...hardware.cash_drawer, ...profile } };
  }
  return { ...hardware, [key]: profile };
}
