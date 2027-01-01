import assert from "node:assert/strict";
import test from "node:test";

import { isAuthErrorText, isAuthFailure } from "./remote";

test("401, 403 and session expiry pause the outbox", () => {
  assert.equal(isAuthFailure({ status: 401, error: { message: "JWT expired" } }), true);
  assert.equal(isAuthFailure({ status: 403, error: { code: "42501" } }), true);
  assert.equal(isAuthFailure({ status: 400, error: { code: "28000", message: "session expired" } }), true);
  assert.equal(isAuthFailure({ status: 500, error: { code: "57014" } }), false);
  assert.equal(isAuthErrorText("انتهت الجلسة. سجّل الدخول مجددًا لإكمال المزامنة."), true);
  assert.equal(isAuthErrorText("تعذر الوصول إلى الخادم. ستتم إعادة المحاولة تلقائيًا."), false);
});
