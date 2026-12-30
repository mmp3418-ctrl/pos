import type { SetupAccess } from "@/lib/setup/access";

export type SetupStatus = {
  access: SetupAccess;
  username: string | null;
};

export type SetupResult =
  | { ok: true; warning: string | null; next: "/" | "/login" }
  | { ok: false; error: string; step: "logo" | "account" | null; adminCreated: boolean };

export type ResetResponse = {
  ok: boolean;
  error?: string;
  code?: "migration_missing";
};
