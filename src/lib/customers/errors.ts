export function getCustomerErrorMessage(
  error: { message?: string; code?: string } | null,
  fallback: string,
): string {
  const message = error?.message?.trim() ?? "";

  if (
    (message.includes("record_customer_payment") &&
      message.includes("Could not find the function")) ||
    error?.code === "PGRST202"
  ) {
    return "دالة تحصيل دين العميل غير موجودة. نفّذ ترحيل 008_record_customer_payment ثم أعد المحاولة.";
  }

  if (message.includes("is_active") && message.includes("does not exist")) {
    return "عمود حالة العميل غير موجود. نفّذ ترحيل 008_record_customer_payment ثم أعد المحاولة.";
  }

  if (message) {
    return message.replace(/^.*ERROR:\s*/i, "");
  }

  return fallback;
}
