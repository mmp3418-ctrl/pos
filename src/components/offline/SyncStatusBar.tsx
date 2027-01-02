"use client";

import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { CloudAlert, CloudCheck, CloudDownload, CloudUpload, RefreshCw, WifiOff, Zap } from "lucide-react";

import { StoragePersistence } from "@/components/offline/StoragePersistence";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/lib/format";
import type { SyncItem } from "@/lib/offline/operations";
import { isFailed, withDependents } from "@/lib/offline/queue";
import { cn } from "@/lib/utils";
import { useAppSync } from "@/providers/AppSyncProvider";
import { useOfflineSync } from "@/providers/OfflineSyncProvider";

const STATUS_LABELS: Record<SyncItem["status"], string> = {
  pending: "بالانتظار",
  syncing: "جارٍ الإرسال",
  synced: "تمت المزامنة",
  failed: "فشلت",
  conflict: "تحتاج مراجعة",
};

function QueueRow({ item, dependents }: { item: SyncItem; dependents: number }) {
  const { storeSettings } = useAppSync();
  const { online, retry, discard } = useOfflineSync();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const failed = isFailed(item);
  const local = Boolean(item.id && item.created_at && Array.isArray(item.effects));
  const actionable = local && item.status !== "synced" && item.status !== "syncing";

  async function run(action: (id: string) => Promise<void>) {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await action(item.id);
    } catch (cause) {
      console.warn("queue action failed", cause);
      setError("تعذر تنفيذ الإجراء. أعد المحاولة.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="space-y-2 py-4 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-words font-medium text-zinc-900">{item.label}</p>
        <p className={cn("text-sm font-medium", failed ? "text-danger" : "text-zinc-600")}>{STATUS_LABELS[item.status]}</p>
      </div>
      <p className="text-sm tabular-nums text-zinc-600">
        {formatDateTime(item.created_at, { locale: storeSettings.locale, timeZone: storeSettings.timezone })}
        {item.attempts > 0 ? ` · المحاولات: ${item.attempts}` : ""}
      </p>
      {item.status === "pending" && item.retry_count && item.next_retry_at ? (
        <p className="text-sm tabular-nums text-zinc-600">
          إعادة المحاولة رقم {item.retry_count} بعد {formatDateTime(item.next_retry_at, { locale: storeSettings.locale, timeZone: storeSettings.timezone })}
        </p>
      ) : null}
      {item.lastError || item.error ? <p className="text-sm text-zinc-900">{item.lastError || item.error}</p> : null}
      {item.failedAt ? (
        <p className="text-sm tabular-nums text-zinc-600">
          فشلت في {formatDateTime(item.failedAt, { locale: storeSettings.locale, timeZone: storeSettings.timezone })}
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
      {actionable && !confirming ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={busy || !online} onClick={() => void run(retry)}>
            {busy ? "جارٍ الإرسال..." : "إعادة محاولة"}
          </button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(true)}>
            تجاهل/حذف من الطابور
          </button>
        </div>
      ) : null}
      {confirming ? (
        <div className="space-y-2">
          <p className="text-sm text-zinc-900">
            ستُحذف هذه العملية من الطابور ويُلغى أثرها المحلي
            {dependents > 0 ? `، ومعها ${dependents} من العمليات المرتبطة بها` : ""}. هل تريد المتابعة؟
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary text-danger" disabled={busy} onClick={() => void run(discard)}>
              تأكيد الحذف
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>
              إلغاء
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function SyncStatusBar({ compact = false }: { compact?: boolean }) {
  const { online, pending, failed, items, legacySales, legacyFailed, settingsPending, settingsFailed, syncing, message, lastSyncAt, syncNow, forceSync, pullCloud, retryFailed } = useOfflineSync();
  const { storeSettings } = useAppSync();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const parts = [
    !online ? "غير متصل" : syncing ? "جارٍ المزامنة" : pending + failed === 0 ? "متزامن" : null,
    pending > 0 ? `${pending} بالانتظار` : null,
    failed > 0 ? `${failed} فشلت` : null,
  ].filter(Boolean);
  const label = parts.join(" · ");
  const total = pending + failed;
  const icon = !online ? WifiOff : failed > 0 ? CloudAlert : total > 0 || syncing ? CloudUpload : CloudCheck;

  return (
    <div className={cn("flex min-w-0 items-center gap-1 text-sm", !compact && "flex-wrap")}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`حالة المزامنة: ${label}`}
        title={label}
        className={cn(
          "btn-ghost min-w-0 gap-2 tabular-nums",
          failed > 0 ? "text-danger" : !online ? "text-warning" : total > 0 ? "text-zinc-900" : "text-zinc-600",
        )}
      >
        <Icon icon={icon} size="sm" />
        <span role="status" className={cn(compact && "max-w-48 truncate max-md:hidden")}>{label}</span>
        {compact && total > 0 ? <span aria-hidden="true" className="md:hidden">{total}</span> : null}
      </button>
      <button type="button" disabled={!online} onClick={() => void syncNow()} className="btn-ghost" aria-label="مزامنة الآن" title="مزامنة الآن">
        <Icon icon={RefreshCw} className={syncing ? "animate-spin motion-reduce:animate-none" : undefined} />
        {compact ? <span className="max-lg:sr-only">مزامنة الآن</span> : "مزامنة الآن"}
      </button>
      <button type="button" disabled={!online || syncing} onClick={() => void forceSync()} className="btn-secondary" aria-label="مزامنة قسرية الآن" title="مزامنة قسرية الآن">
        <Icon icon={Zap} />
        {compact ? <span className="max-md:sr-only">مزامنة قسرية الآن</span> : "مزامنة قسرية الآن"}
      </button>
      <button type="button" disabled={!online || syncing} onClick={() => void pullCloud()} className="btn-secondary" aria-label="سحب البيانات من السحابة" title="سحب البيانات من السحابة">
        <Icon icon={CloudDownload} />
        {compact ? <span className="max-lg:sr-only">سحب البيانات من السحابة</span> : "سحب البيانات من السحابة"}
      </button>

      {/* The header's backdrop filter would otherwise clip a fixed dialog. */}
      {open
        ? createPortal(
            <Dialog title="حالة المزامنة" open onClose={close}>
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="tabular-nums text-zinc-900">
                    {online ? "متصل" : "غير متصل"} · بالانتظار: {pending} · فشلت: {failed}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-primary" disabled={!online} onClick={() => void syncNow()}>
                      <Icon icon={RefreshCw} className={syncing ? "animate-spin motion-reduce:animate-none" : undefined} />
                      مزامنة الآن
                    </button>
                    <button type="button" className="btn-secondary" disabled={!online} onClick={() => void forceSync()}>
                      مزامنة قسرية الآن
                    </button>
                    <button type="button" className="btn-secondary" disabled={!online} onClick={() => void pullCloud()}>
                      سحب البيانات من السحابة
                    </button>
                    {failed > 0 ? (
                      <button type="button" className="btn-secondary" disabled={syncing || !online} onClick={() => void retryFailed()}>
                        إعادة محاولة الفاشل
                      </button>
                    ) : null}
                  </div>
                </div>
                <StoragePersistence />
                {message ? <p role="status" className="text-zinc-900">{message}</p> : null}
                {lastSyncAt ? (
                  <p className="text-sm tabular-nums text-zinc-600">
                    آخر مزامنة ناجحة: {formatDateTime(lastSyncAt, { locale: storeSettings.locale, timeZone: storeSettings.timezone })}
                  </p>
                ) : null}
                {legacySales + legacyFailed > 0 ? (
                  <p className="tabular-nums text-zinc-900">فواتير محفوظة من إصدار سابق: {legacySales + legacyFailed}</p>
                ) : null}
                {settingsPending ? <p className="text-zinc-900">تعديلات الإعدادات بانتظار الإرسال.</p> : null}
                {settingsFailed ? <p className="text-zinc-900">تعذر إرسال تعديلات الإعدادات. استخدم إعادة محاولة الفاشل.</p> : null}
                {items.length > 0 ? (
                  <ul className="divide-y divide-zinc-200">
                    {items.map((item) => (
                      <QueueRow key={item.id} item={item} dependents={withDependents(items, item.id).length - 1} />
                    ))}
                  </ul>
                ) : total === 0 ? (
                  <p className="py-6 text-center text-zinc-600">
                    {online ? "كل العمليات متزامنة." : "لا توجد عمليات بالانتظار. ما تسجّله الآن يُحفظ على الجهاز ويُرسل عند عودة الاتصال."}
                  </p>
                ) : null}
              </div>
            </Dialog>,
            document.body,
          )
        : null}
    </div>
  );
}
