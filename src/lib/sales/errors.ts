export function getRefundErrorMessage(error: { message?: string } | null): string {
  const message = error?.message?.trim();

  if (!message) {
    return "تعذر تنفيذ المرتجع. حاول مرة أخرى.";
  }

  if (
    (message.includes("refund_sale") && message.includes("Could not find the function")) ||
    message.includes("PGRST202")
  ) {
    return "دالة المرتجع غير موجودة. نفّذ ترحيل 006_refund_sale ثم أعد المحاولة.";
  }

  if (message.includes("sale_refunds") || message.includes("sale_refund_items")) {
    return "جداول المرتجع غير موجودة. نفّذ ترحيل 006_refund_sale ثم أعد المحاولة.";
  }

  return message.replace(/^.*ERROR:\s*/i, "");
}
