import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/LoginForm";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `تسجيل الدخول | ${DEFAULT_STORE_NAME}`,
  description: "دخول مدير نقطة البيع",
};

export default function LoginPage() {
  return <LoginForm />;
}
