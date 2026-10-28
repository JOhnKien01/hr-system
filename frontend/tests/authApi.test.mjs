import test from "node:test";
import assert from "node:assert/strict";

// The auth API client against a stubbed fetch. This is the layer where a
// wrong call signature hides ("fetcher is not a function"), so every request
// the client makes is checked here.
const calls = [];

function stubFetch(response = { ok: true, status: 200, json: async () => ({ message: "ok", emailSent: true, user: { email: "a@b.com" } }) }) {
  calls.length = 0;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return response;
  };
}

const { forgotPassword, resetPassword, login, verifyEmail, resendVerification, getMe, registerAccount, logout } = await import(
  "../src/api/authApi.js"
);

test.beforeEach(() => stubFetch());

test("forgotPassword posts the address to the reset endpoint", async () => {
  await forgotPassword("Ana.Reyes@Gmail.com");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/auth/forgot-password");
  assert.equal(calls[0].options.method, "POST");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.email, "ana.reyes@gmail.com");
});

test("forgotPassword tells the backend which frontend origin the user is on", async () => {
  await forgotPassword("ana.reyes@gmail.com");
  const body = JSON.parse(calls[0].options.body);
  assert.ok("appOrigin" in body, "the origin hint must be sent");
});

test("forgotPassword sends the session cookie", async () => {
  await forgotPassword("ana.reyes@gmail.com");
  assert.equal(calls[0].options.credentials, "include");
});

test("forgotPassword surfaces the server's error message", async () => {
  stubFetch({
    ok: false,
    status: 400,
    json: async () => ({ error: "Please enter a valid email address." }),
  });
  await assert.rejects(() => forgotPassword("ana.reyes@gmail.com"), (err) => {
    assert.match(err.message, /valid email address/);
    return true;
  });
});

test("resetPassword posts the token and the new password", async () => {
  await resetPassword({ token: "abc", password: "Str0ng!Pass", confirmPassword: "Str0ng!Pass" });
  assert.equal(calls[0].url, "/api/auth/reset-password");
  assert.equal(calls[0].options.method, "POST");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.token, "abc");
  assert.equal(body.password, "Str0ng!Pass");
});

test("login posts the credentials and reads the session cookie", async () => {
  await login({ email: "ana.reyes@gmail.com", password: "Str0ng!Pass" });
  assert.equal(calls[0].url, "/api/auth/login");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.credentials, "include");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.email, "ana.reyes@gmail.com");
  assert.equal(body.rememberMe, false, "remember me defaults to off (browser-session cookie)");
});

test("login forwards the remember-me choice to the backend", async () => {
  await login({ email: "ana.reyes@gmail.com", password: "Str0ng!Pass", rememberMe: true });
  assert.equal(JSON.parse(calls[0].options.body).rememberMe, true);
});

test("verifyEmail posts the code and the address", async () => {
  await verifyEmail({ email: "ana.reyes@gmail.com", code: "123456" });
  assert.equal(calls[0].url, "/api/auth/verify-email");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.code, "123456");
  assert.equal(body.email, "ana.reyes@gmail.com");
});

test("resendVerification posts the address", async () => {
  await resendVerification("ana.reyes@gmail.com");
  assert.equal(calls[0].url, "/api/auth/resend-verification");
  assert.equal(JSON.parse(calls[0].options.body).email, "ana.reyes@gmail.com");
});

test("registerAccount posts the registration form", async () => {
  await registerAccount({ firstName: "Ana", lastName: "Reyes", email: "a@b.com", password: "Str0ng!Pass", confirmPassword: "Str0ng!Pass" });
  assert.equal(calls[0].url, "/api/auth/register");
  assert.equal(calls[0].options.method, "POST");
});

test("getMe asks the backend who the session belongs to", async () => {
  await getMe();
  assert.equal(calls[0].url, "/api/auth/me");
  assert.equal(calls[0].options.credentials, "include");
});

test("getMe re-checks every time the answer is 'not signed in'", async () => {
  await logout(); // drop any answer cached by the tests above
  stubFetch({ ok: false, status: 401, json: async () => ({ error: "Not signed in." }) });
  await getMe();
  await getMe();
  assert.equal(calls.length, 2, "a 401 must never be cached");
});

test("getMe reuses a fresh signed-in answer within the cache window", async () => {
  stubFetch(); // 200
  await getMe();
  await getMe();
  assert.equal(calls.length, 1, "the second call within the window must not re-fetch");
});

test("logout clears the cached /me answer", async () => {
  await getMe(); // cache hit — no fetch
  assert.equal(calls.length, 0);
  await logout();
  await getMe();
  assert.equal(calls.length, 2, "logout POST + a fresh /me fetch, nothing cached");
});
