"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCw, Store } from "lucide-react";

import { SettingsFeedback } from "@/components/settings/SettingsSection";
import { SetupSignIn } from "@/components/setup/SetupSignIn";
import { ActivityStep, AdminStep, DetailsStep, LogoStep } from "@/components/setup/SetupSteps";
import { Icon } from "@/components/ui/Icon";
import { signOut } from "@/lib/auth/pos-auth";
import { fetchSetupStatus, submitSetup } from "@/lib/setup/client";
import type { SetupStatus } from "@/lib/setup/contract";
import { saveLocalSetupFlag } from "@/lib/setup/state";
import {
  hasErrors,
  validateActivity,
  validateAdminSetup,
  validateStoreDetails,
  validateStoreSetup,
  type AdminSetupInput,
  type AdminSetupValues,
  type FieldErrors,
  type StoreSetupInput,
} from "@/lib/setup/validation";
import { validateLogoFile } from "@/lib/uploads/logo";
import { cn } from "@/lib/utils";

const STEPS = ["نشاط المحل", "بيانات المحل", "شعار المحل", "حساب المدير"] as const;
const EMPTY_ADMIN: AdminSetupInput = { full_name: "", username: "", password: "", confirm_password: "" };
const NETWORK_ERROR = "تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.";

type Logo = { file: File; url: string };

function enterDashboard() {
  window.location.replace("/");
}

export function SetupWizard() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [store, setStore] = useState<StoreSetupInput>({
    category: "",
    custom_activity: "",
    store_name: "",
    phone: "",
    address: "",
    currency_code: "LYD",
  });
  const [admin, setAdmin] = useState<AdminSetupInput>(EMPTY_ADMIN);
  const [storeErrors, setStoreErrors] = useState<FieldErrors<keyof StoreSetupInput>>({});
  const [adminErrors, setAdminErrors] = useState<FieldErrors<keyof AdminSetupInput>>({});
  const [logo, setLogo] = useState<Logo | null>(null);
  const [logoError, setLogoError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<{ message: string; next: string } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    setStatus(null);
    try {
      const next = await fetchSetupStatus();
      if (next.access === "done") {
        await saveLocalSetupFlag(true);
        enterDashboard();
        return;
      }
      setStatus(next);
    } catch (cause) {
      console.warn("setup status failed", cause);
      const message = cause instanceof Error && cause.name === "Error" ? cause.message : NETWORK_ERROR;
      setLoadError(message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (logo) {
        URL.revokeObjectURL(logo.url);
      }
    };
  }, [logo]);

  function goTo(next: number) {
    setError(null);
    setStep(next);
    headingRef.current?.focus();
  }

  async function selectLogo(file: File) {
    const check = await validateLogoFile(file);
    if (!check.ok) {
      setLogoError(check.error);
      return;
    }
    setLogoError(undefined);
    setLogo({ file, url: URL.createObjectURL(file) });
  }

  async function switchAccount() {
    await signOut();
    await load();
  }

  async function finish() {
    if (!status || submitting.current) {
      return;
    }

    const validated = validateStoreSetup(store);
    if (!validated.ok) {
      setStoreErrors(validated.errors);
      goTo(hasErrors(validateActivity(store)) ? 0 : 1);
      return;
    }
    let account: AdminSetupValues | null = null;
    if (status.access === "create") {
      const checked = validateAdminSetup(admin);
      setAdminErrors(checked.ok ? {} : checked.errors);
      if (!checked.ok) {
        goTo(3);
        return;
      }
      account = checked.values;
    }

    submitting.current = true;
    setPending(true);
    setError(null);

    const result = await submitSetup(validated.values, account, logo?.file ?? null);
    if (result.ok) {
      if (!result.warning) {
        enterDashboard();
        return;
      }
      setFinished({ message: result.warning, next: result.next });
    } else {
      if (result.adminCreated && account) {
        setStatus({ access: "resume", username: account.username });
        setAdmin(EMPTY_ADMIN);
      }
      if (result.step === "logo") {
        goTo(2);
        setLogoError(result.error);
      } else {
        setError(result.error);
      }
    }

    submitting.current = false;
    setPending(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 3) {
      void finish();
      return;
    }
    const errors = step === 0 ? validateActivity(store) : step === 1 ? validateStoreDetails(store) : {};
    setStoreErrors(errors);
    if (!hasErrors(errors)) {
      goTo(step + 1);
    }
  }

  const access = status?.access;
  const validatedStore = validateStoreSetup(store);
  const storeProps = {
    values: store,
    errors: storeErrors,
    onChange: (key: keyof StoreSetupInput, value: string) => {
      setStore((current) => ({ ...current, [key]: value }));
      setStoreErrors((current) => ({ ...current, [key]: undefined }));
    },
  };

  return (
    <section className="app-card w-full max-w-xl p-6 sm:p-10">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Icon icon={Store} />
        </span>
        <h1 className="text-lg font-semibold">إعداد المنظومة</h1>
      </div>

      <div className="mt-8">
        {loadError ? (
          <div className="space-y-5">
            <SettingsFeedback error={loadError} />
            <button type="button" onClick={() => void load()} className="btn-secondary">
              <Icon icon={RotateCw} />
              إعادة المحاولة
            </button>
          </div>
        ) : !status || !access ? (
          <div role="status" className="min-h-72 space-y-4">
            <p className="text-muted">جارٍ تجهيز الإعداد...</p>
            <div aria-hidden="true" className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((slot) => (
                <div key={slot} className="h-14 animate-pulse rounded-xl bg-surface-raised" />
              ))}
            </div>
          </div>
        ) : finished ? (
          <div className="space-y-5">
            <SettingsFeedback success={finished.message} />
            <button
              type="button"
              onClick={() => window.location.replace(finished.next)}
              className="btn-primary w-full"
            >
              متابعة
            </button>
          </div>
        ) : access === "signin" ? (
          <SetupSignIn onSignedIn={() => void load()} />
        ) : access === "forbidden" ? (
          <div className="space-y-5">
            <SettingsFeedback error="إعداد المنظومة متاح لحساب المدير فقط." />
            <button type="button" onClick={() => void switchAccount()} className="btn-secondary">
              الدخول بحساب آخر
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <ol className="grid grid-cols-4 gap-2" aria-label="خطوات الإعداد">
              {STEPS.map((label, index) => (
                <li key={label} aria-current={index === step ? "step" : undefined}>
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-colors",
                      index <= step ? "bg-primary" : "bg-surface-raised",
                    )}
                  />
                  <span className="sr-only">{label}</span>
                </li>
              ))}
            </ol>
            <p className="mt-5 text-muted">
              الخطوة <span className="tabular-nums">{step + 1}</span> من{" "}
              <span className="tabular-nums">{STEPS.length}</span>
            </p>
            <h2 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-semibold outline-none focus-visible:shadow-none">
              {STEPS[step]}
            </h2>

            <div className="mt-6 min-h-72">
              {step === 0 ? <ActivityStep {...storeProps} /> : null}
              {step === 1 ? <DetailsStep {...storeProps} /> : null}
              {step === 2 ? (
                <LogoStep
                  previewUrl={logo?.url ?? null}
                  storeName={store.store_name}
                  activity={validatedStore.ok ? validatedStore.values.business_activity : ""}
                  error={logoError}
                  onSelect={(file) => void selectLogo(file)}
                  onRemove={() => {
                    setLogo(null);
                    setLogoError(undefined);
                  }}
                />
              ) : null}
              {step === 3 ? (
                <AdminStep
                  values={admin}
                  errors={adminErrors}
                  existingUsername={access === "resume" ? status.username : null}
                  onChange={(key, value) => {
                    setAdmin((current) => ({ ...current, [key]: value }));
                    setAdminErrors((current) => ({ ...current, [key]: undefined }));
                  }}
                />
              ) : null}
            </div>

            <div className="mt-6 space-y-4">
              <SettingsFeedback error={error} />
              <div className="flex flex-wrap items-center justify-between gap-3">
                {step > 0 ? (
                  <button type="button" disabled={pending} onClick={() => goTo(step - 1)} className="btn-ghost">
                    <Icon icon={ArrowRight} />
                    السابق
                  </button>
                ) : (
                  <span />
                )}
                <button type="submit" disabled={pending} className="btn-primary">
                  {step < 3 ? (
                    <>
                      {step === 2 && !logo ? "تخطي" : "التالي"}
                      <Icon icon={ArrowLeft} />
                    </>
                  ) : (
                    <>
                      <Icon icon={Check} />
                      {pending ? "جارٍ الحفظ..." : "إنهاء الإعداد"}
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
