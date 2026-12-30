import type { UserRole } from "@/types/database";

/**
 * done: setup already finished.
 * create: no active admin exists, so the first admin account is created.
 * signin: an existing admin must sign in first.
 * forbidden: signed in without permission to finish setup.
 * resume: the signed-in admin finishes setup with the current account.
 */
export type SetupAccess = "done" | "create" | "signin" | "forbidden" | "resume";

export function resolveSetupAccess(input: {
  hasAdmin: boolean;
  completed: boolean;
  actorRole: UserRole | null;
}): SetupAccess {
  if (!input.hasAdmin) {
    return "create";
  }
  if (input.completed) {
    return "done";
  }
  if (!input.actorRole) {
    return "signin";
  }
  return input.actorRole === "admin" ? "resume" : "forbidden";
}
