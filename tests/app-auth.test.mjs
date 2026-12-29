import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import vm from "node:vm";

import { APP_JS } from "../apps/worker/src/app-assets.ts";

function createHarness({ fetch, beforeLock, disableLocks = false, enableBroadcast = false, sharedStorage, onBroadcast, locationSearch = "", sessionStorageSetThrows = false, localStorageSetThrows = false, confirmResult = true, nowMs = Date.now() } = {}) {
  const storage = sharedStorage ?? new Map();
  const sessionStorageValues = new Map();
  const lockCalls = [];
  const broadcastMessages = [];
  const locationAssignments = [];
  const confirmationMessages = [];
  let broadcastChannelInstance = null;
  const elements = new Map();
  let focusedId = null;
  let insideLock = false;
  let lockTail = Promise.resolve();
  let clockMs = nowMs;
  let nextTimerId = 1;
  const timers = new Map();

  class HarnessDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clockMs]));
    }

    static now() {
      return clockMs;
    }
  }

  class HarnessFormData {
    constructor(form) {
      this.form = form;
    }

    get(name) {
      return this.form?.elements?.[name]?.value ?? null;
    }
  }

  function element(id) {
    if (elements.has(id)) return elements.get(id);
    const value = {
      id,
      className: "",
      disabled: false,
      elements: {
        email: {
          value: "",
          validity: { typeMismatch: false },
          removeAttribute(name) { delete this[name]; },
          setAttribute(name, attributeValue) { this[name] = attributeValue; }
        },
        password: {
          value: "",
          validity: {},
          removeAttribute(name) { delete this[name]; },
          setAttribute(name, attributeValue) { this[name] = attributeValue; }
        }
      },
      listeners: new Map(),
      textContent: "",
      addEventListener(type, listener) {
        this.listeners.set(type, listener);
      },
      focus() {
        focusedId = id;
      },
      querySelector() {
        return element(`${id}-button`);
      },
      removeAttribute(name) {
        delete this[name];
      },
      setAttribute(name, attributeValue) {
        this[name] = attributeValue;
      }
    };
    elements.set(id, value);
    return value;
  }

  const app = element("app");
  class HarnessBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = new Map();
      broadcastChannelInstance = this;
    }

    addEventListener(type, listener) {
      this.listeners.set(type, listener);
    }

    postMessage(message) {
      broadcastMessages.push({ channel: this.name, message });
      onBroadcast?.(message);
    }
  }

  const context = {
    BroadcastChannel: enableBroadcast ? HarnessBroadcastChannel : undefined,
    FormData: HarnessFormData,
    Set,
    URL,
    URLSearchParams,
    Date: HarnessDate,
    crypto: webcrypto,
    setTimeout(callback, delay = 0) {
      const id = nextTimerId;
      nextTimerId += 1;
      timers.set(id, { callback, dueAt: clockMs + Math.max(0, Number(delay) || 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    document: {
      getElementById(id) {
        return element(id);
      }
    },
    window: {
      location: {
        pathname: "/",
        search: locationSearch,
        assign(url) {
          locationAssignments.push(url);
        },
        replace(url) {
          locationAssignments.push(url);
        }
      }
    },
    fetch: (...args) => (fetch ?? (async () => Response.json({})))(...args, { insideLock, storage }),
    confirm(message) {
      confirmationMessages.push(message);
      return confirmResult;
    },
    localStorage: {
      getItem(key) {
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (localStorageSetThrows) throw new Error("localStorage unavailable");
        storage.set(key, String(value));
      }
    },
    sessionStorage: {
      getItem(key) {
        return sessionStorageValues.get(key) ?? null;
      },
      setItem(key, value) {
        if (sessionStorageSetThrows) throw new Error("sessionStorage unavailable");
        sessionStorageValues.set(key, String(value));
      },
      removeItem(key) {
        sessionStorageValues.delete(key);
      }
    },
    navigator: disableLocks ? {} : {
      locks: {
        async request(name, options, operation) {
          lockCalls.push({ name, options });
          const previousLock = lockTail;
          let releaseLock;
          lockTail = new Promise((resolve) => {
            releaseLock = resolve;
          });
          await previousLock;
          beforeLock?.(storage);
          insideLock = true;
          try {
            return await operation();
          } finally {
            insideLock = false;
            releaseLock();
          }
        }
      }
    }
  };
  context.globalThis = context;

  const source = APP_JS.replace(/\n(?:loadSession|startApp)\(\);\s*$/, "") + `
globalThis.__appAuthTest = {
  startApp: typeof startApp === "function" ? startApp : loadSession,
  requestJson,
  validateLoginForm,
  validateWorkspaceForm,
  updateWorkspaceFieldErrors,
  isTerminalSessionError,
  isTerminalAccessAuthorizationError,
  isAccessReauthenticationError,
  readAuthenticationVersion,
  loadSession,
  logout,
  renderLogin,
  renderLoadFailure,
  renderShell,
  resolveCurrentWorkspace,
  selectCurrentWorkspace,
  restoreUncertainWorkspaceCreation,
  createWorkspace,
  reloadWorkspaces,
  loadWorkspaceMembers,
  addWorkspaceMember,
  updateWorkspaceMemberFromUi,
  replaceCurrentSession,
  setBox,
  getCurrentSession: () => currentSession,
  getWorkspaceMembersState: () => workspaceMembersState
};`;
  vm.runInNewContext(source, context);
  return {
    api: context.__appAuthTest,
    app,
    element,
    focusedId: () => focusedId,
    broadcastMessages,
    confirmationMessages,
    locationAssignments,
    lockCalls,
    holdAuthenticationLock(operation) {
      return context.navigator?.locks?.request("meccha-manual-authentication", { mode: "exclusive" }, operation);
    },
    storage,
    sessionStorageValues,
    sessionStorage: context.sessionStorage,
    advanceTime(ms) {
      clockMs += ms;
      while (true) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.dueAt <= clockMs)
          .sort((left, right) => left[1].dueAt - right[1].dueAt)[0];
        if (!due) break;
        timers.delete(due[0]);
        due[1].callback();
      }
    },
    emitBroadcast(data) {
      return broadcastChannelInstance?.listeners.get("message")?.({ data });
    }
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function waitForCondition(predicate, message) {
  for (let turn = 0; turn < 100; turn += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail(message);
}

test("OAuth成功は共有Cookieの主体変更を旧shellのタブへ通知して旧アカウント画面からの作成を防ぐ", async () => {
  const sharedStorage = new Map();
  const creations = [];
  let cookieUser = "user-A";
  const fetch = async (path, options = {}) => {
    if (path === "/api/workspaces" && options.method === "POST") {
      creations.push({ displayedUser: tabA.api.getCurrentSession()?.user?.id, cookieUser });
      return Response.json({ workspaceId: "11111111-1111-4111-8111-111111111111" });
    }
    return Response.json({ authMode: "product", user: { id: cookieUser }, workspaces: [] });
  };
  const tabA = createHarness({ fetch, sharedStorage, enableBroadcast: true });
  await tabA.api.loadSession();
  assert.equal(tabA.api.getCurrentSession().user.id, "user-A");
  const oldForm = tabA.element("workspace-form");
  oldForm.elements.name = { value: "合成ワークスペース" };
  oldForm.elements.slug = { value: "oauth-switch" };
  const previousVersion = tabA.api.readAuthenticationVersion();
  // callbackの成功でブラウザ共有Cookieがuser-Bへ切り替わり、成功先を開く。
  cookieUser = "user-B";
  const tabB = createHarness({
    fetch, sharedStorage, enableBroadcast: true,
    locationSearch: "?auth=complete&return=%2Fmanuals",
    onBroadcast: (message) => tabA.emitBroadcast(message)
  });
  await tabB.api.startApp();
  // 旧画面が残る場合、利用者はそのまま作成を押せてしまう（修正前の再現）。
  if (tabA.api.getCurrentSession()?.user?.id === "user-A" && /class="shell"/.test(tabA.app.innerHTML)) {
    await tabA.api.createWorkspace({ preventDefault() {}, currentTarget: oldForm });
  }
  assert.deepEqual(creations, [], "user-Aの画面からuser-BのCookieで作成を送信してはいけない");
  await waitForCondition(() => tabA.api.getCurrentSession()?.user?.id === "user-B", "タブAは最新主体へ追従する");
  assert.notEqual(tabA.api.readAuthenticationVersion(), previousVersion);
  assert.equal(tabB.broadcastMessages.length, 1);
  assert.deepEqual(Object.keys(tabB.broadcastMessages[0].message).sort(), ["type", "version"]);
  assert.deepEqual(tabB.locationAssignments, ["/manuals"]);
  assert.equal(tabA.broadcastMessages.length, 0, "session再取得は通知を反復しない");
});

test("OAuth復帰は既存Web Lockの取得後に認証世代を進め通知してから許可済み戻り先へ移動する", async () => {
  const release = deferred();
  const harness = createHarness({ enableBroadcast: true, locationSearch: "?auth=complete&return=%2Fonboarding%2Fcontinue" });
  const previousVersion = harness.api.readAuthenticationVersion();
  const holding = harness.holdAuthenticationLock(() => release.promise);
  const completion = harness.api.startApp();
  await waitForCondition(() => harness.lockCalls.length === 2, "OAuthは既存の認証lockで待機する");
  assert.equal(harness.api.readAuthenticationVersion(), previousVersion);
  assert.equal(harness.broadcastMessages.length, 0);
  assert.deepEqual(harness.locationAssignments, []);
  release.resolve();
  await holding;
  await completion;
  assert.notEqual(harness.api.readAuthenticationVersion(), previousVersion);
  assert.equal(harness.broadcastMessages[0].message.version, harness.api.readAuthenticationVersion());
  assert.deepEqual(harness.locationAssignments, ["/onboarding/continue"]);
  assert.ok(harness.lockCalls.every(({ name, options }) => name === "meccha-manual-authentication" && options.mode === "exclusive"));
});

test("OAuth復帰の同期不能時も他タブへ通知し元操作へは進まない", async () => {
  for (const options of [{ disableLocks: true }, { localStorageSetThrows: true }]) {
    const harness = createHarness({
      ...options, enableBroadcast: true, locationSearch: "?auth=complete&return=%2Fonboarding%2Fcontinue",
      fetch: async () => Response.json({ google: true, chatgpt: false, password: false })
    });
    await harness.api.startApp();
    assert.deepEqual(harness.locationAssignments, []);
    assert.equal(harness.broadcastMessages.length, 1);
    assert.match(harness.app.innerHTML, /安全にログイン状態を変更できません/);
    assert.doesNotMatch(harness.app.innerHTML, /class="shell"/);
  }
});

test("OAuth復帰マーカーは固定戻り先以外へ移動せず通常session読込は認証通知を送らない", async () => {
  for (const returnPath of ["/", "https://outside.invalid/", "//outside.invalid/", "/manuals?auth=complete", "/onboarding/continue#token"]) {
    const harness = createHarness({ enableBroadcast: true, locationSearch: "?auth=complete&return=" + encodeURIComponent(returnPath) });
    await harness.api.startApp();
    assert.deepEqual(harness.locationAssignments, ["/"]);
  }
  const harness = createHarness({ enableBroadcast: true, fetch: async () => Response.json({ authMode: "product", user: { id: "user-B" }, workspaces: [] }) });
  await harness.api.startApp();
  assert.equal(harness.api.getCurrentSession().user.id, "user-B");
  assert.equal(harness.broadcastMessages.length, 0);
});

test("refresh要求は認証Web Lock内で現Cookieを再確認してから専用POSTと再送を行う", async () => {
  const calls = [];
  const { api, lockCalls } = createHarness({
    fetch: async (path, options = {}, meta) => {
      calls.push({ path, method: options.method ?? "GET", insideLock: meta.insideLock });
      if (calls.length <= 2) {
        return Response.json({ code: "SESSION_REFRESH_REQUIRED", message: "ログイン状態を更新してください。" }, { status: 401 });
      }
      if (path === "/api/auth/refresh") return Response.json({ status: "ok" });
      return Response.json({ user: { id: "user-1" }, workspaces: [] });
    }
  });

  const payload = await api.requestJson("/api/session");

  assert.equal(payload.user.id, "user-1");
  assert.deepEqual(calls.map(({ path, method }) => [path, method]), [
    ["/api/session", "GET"],
    ["/api/session", "GET"],
    ["/api/auth/refresh", "POST"],
    ["/api/session", "GET"]
  ]);
  assert.equal(lockCalls.length, 1);
  assert.equal(lockCalls[0].name, "meccha-manual-authentication");
  assert.equal(calls[0].insideLock, false);
  assert.equal(calls[1].insideLock, true);
  assert.equal(calls[2].insideLock, true);
  assert.equal(calls[3].insideLock, true);
});

test("lock待機中に別要求がrefresh済みなら追加refreshを送信しない", async () => {
  const calls = [];
  const { api } = createHarness({
    fetch: async (path, options = {}, meta) => {
      calls.push({ path, method: options.method ?? "GET", insideLock: meta.insideLock });
      if (calls.length === 1) {
        return Response.json({ code: "SESSION_REFRESH_REQUIRED", message: "ログイン状態を更新してください。" }, { status: 401 });
      }
      return Response.json({ user: { id: "user-1" }, workspaces: [] });
    }
  });

  const payload = await api.requestJson("/api/session");

  assert.equal(payload.user.id, "user-1");
  assert.deepEqual(calls.map(({ path }) => path), ["/api/session", "/api/session"]);
  assert.equal(calls[1].insideLock, true);
});

test("同時2要求はFIFO Web Lockでrefreshを1回だけ実行する", async () => {
  const initialRequestsReady = deferred();
  const calls = [];
  let initialRequestCount = 0;
  let refreshed = false;
  const { api, lockCalls } = createHarness({
    fetch: async (path, options = {}, meta) => {
      calls.push({ path, insideLock: meta.insideLock });
      if (path === "/api/auth/refresh") {
        refreshed = true;
        return Response.json({ status: "ok" });
      }
      if (!meta.insideLock) {
        initialRequestCount += 1;
        if (initialRequestCount === 2) initialRequestsReady.resolve();
        await initialRequestsReady.promise;
        return Response.json({
          code: "SESSION_REFRESH_REQUIRED",
          message: "ログイン状態を更新してください。"
        }, { status: 401 });
      }
      if (!refreshed) {
        return Response.json({
          code: "SESSION_REFRESH_REQUIRED",
          message: "ログイン状態を更新してください。"
        }, { status: 401 });
      }
      return Response.json({ user: { id: "user-1" }, workspaces: [] });
    }
  });

  const [first, second] = await Promise.all([
    api.requestJson("/api/session"),
    api.requestJson("/api/session")
  ]);

  assert.equal(first.user.id, "user-1");
  assert.equal(second.user.id, "user-1");
  assert.equal(calls.filter(({ path }) => path === "/api/auth/refresh").length, 1);
  assert.equal(lockCalls.length, 2);
  assert.equal(calls.filter(({ insideLock }) => insideLock).length, 4);
});

test("refreshが終端的に失敗したら認証世代を更新して他タブへ通知する", async () => {
  for (const terminalCode of ["SESSION_EXPIRED", "SESSION_REFRESH_INVALID"]) {
    const { api, broadcastMessages, storage } = createHarness({
      enableBroadcast: true,
      fetch: async (path) => {
        if (path === "/api/auth/refresh") {
          return Response.json({
            code: terminalCode,
            message: "セッションの有効期限が切れました。"
          }, { status: 401 });
        }
        return Response.json({
          code: "SESSION_REFRESH_REQUIRED",
          message: "ログイン状態を更新してください。"
        }, { status: 401 });
      }
    });
    const versionKey = "meccha-manual-authentication-version";
    storage.set(versionKey, `before-${terminalCode}`);

    await assert.rejects(
      api.requestJson("/api/session"),
      (error) => error.code === terminalCode && error.status === 401
    );

    assert.notEqual(storage.get(versionKey), `before-${terminalCode}`, terminalCode);
    assert.equal(broadcastMessages.length, 1, terminalCode);
    assert.equal(broadcastMessages[0].channel, "meccha-manual-authentication", terminalCode);
    assert.equal(broadcastMessages[0].message.type, "authentication-changed", terminalCode);
    assert.equal(broadcastMessages[0].message.reason, undefined, terminalCode);
  }
});

test("product session provider config failure exposes retry and preserves entered values", async () => {
  let providerCalls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      if (path === "/api/session") return Response.json({ user: { id: "product-user-1" }, workspaces: [], manuals: { status: "ready" }, members: { status: "ready" }, authMode: "product" });
      if (path === "/api/auth/providers") {
        providerCalls += 1;
        if (providerCalls === 1) throw new Error("provider unavailable");
        return Response.json({ providers: { google: true, chatgpt: false }, password: false });
      }
      if (path === "/api/auth/logout") return Response.json({ status: "ok" });
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  await harness.api.loadSession();
  harness.api.renderLogin();
  harness.api.setBox("login-message", "セッションの有効期限が切れました。", "error");
  harness.advanceTime(0);
  for (let index = 0; index < 20; index += 1) await Promise.resolve();

  assert.equal(providerCalls, 1);
  assert.match(harness.element("product-auth-buttons").innerHTML, /id="product-auth-retry"/);
  assert.match(harness.app.innerHTML, /id="login-form"[^>]*hidden/);
  assert.match(harness.element("login-message").className, /show/);
  assert.equal(harness.element("login-message").textContent, "セッションの有効期限が切れました。");
  assert.match(harness.element("login-heading").textContent, /ログイン方法を読み込めませんでした/);
  assert.equal(harness.element("login-heading")["data-error"], "");
  harness.element("email").value = "draft@example.test";
  harness.element("password").value = "draft-password";
  harness.element("product-auth-retry").listeners.get("click")();
  harness.advanceTime(0);
  await waitForCondition(() => !harness.element("product-auth-buttons").innerHTML.includes("product-auth-retry"), "provider retry should resolve the provider buttons");

  assert.equal(providerCalls, 2);
  assert.match(harness.element("product-auth-buttons").innerHTML, /api\/auth\/google\/start/);
  assert.match(harness.app.innerHTML, /id="login-form"[^>]*hidden/);
  assert.equal(harness.element("email").value, "draft@example.test");
  assert.equal(harness.element("password").value, "draft-password");
  assert.equal(harness.element("login-message").textContent, "セッションの有効期限が切れました。");
  assert.match(harness.element("login-message").className, /show/);
  assert.equal(harness.element("login-heading").textContent, "Googleでログインしてください。");
  assert.equal(harness.element("login-heading")["data-error"], undefined);
});

test("未確認の初回provider設定失敗はpasswordへfallbackせず、retry成功後だけpasswordを表示する", async () => {
  let providerCalls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      if (path !== "/api/auth/providers") throw new Error(`unexpected fetch: ${path}`);
      providerCalls += 1;
      if (providerCalls === 1) throw new Error("provider unavailable");
      return Response.json({ providers: { google: true, chatgpt: false }, password: true });
    }
  });

  harness.api.renderLogin();
  harness.advanceTime(0);
  await waitForCondition(() => providerCalls === 1 && harness.element("product-auth-buttons").innerHTML?.includes("product-auth-retry"), "初回provider設定失敗を表示できませんでした");
  assert.match(harness.app.innerHTML, /id="login-form"[^>]*hidden/);
  assert.match(harness.element("product-auth-buttons").innerHTML, /id="product-auth-retry"/);
  assert.match(harness.element("login-heading").textContent, /ログイン方法を読み込めませんでした/);
  assert.equal(harness.element("login-heading")["data-error"], "");
  assert.equal(harness.element("login-message").className.includes("show"), false);
  assert.match(harness.element("product-auth-buttons").innerHTML, /aria-describedby="login-heading"/);

  harness.element("email").value = "draft@example.test";
  harness.element("password").value = "draft-password";
  harness.element("product-auth-retry").listeners.get("click")();
  harness.advanceTime(0);
  await waitForCondition(() => providerCalls === 2 && !harness.element("product-auth-buttons").innerHTML.includes("product-auth-retry"), "provider retryが完了しませんでした");

  assert.equal(harness.element("login-form").hidden, false);
  assert.equal(harness.element("email").value, "draft@example.test");
  assert.equal(harness.element("password").value, "draft-password");
  assert.equal(harness.focusedId(), "email");
  assert.match(harness.element("product-auth-buttons").innerHTML, /api\/auth\/google\/start/);
  assert.equal(harness.element("login-message").className.includes("show"), false);
  assert.equal(harness.element("login-heading")["data-error"], undefined);
  assert.equal(harness.element("login-heading").textContent, "ログイン方法を選んでください。");
});

test("lock待機中に認証世代が変わったら古いrefreshを送信しない", async () => {
  const calls = [];
  const { api } = createHarness({
    beforeLock(storage) {
      storage.set("meccha-manual-authentication-version", "new-login-version");
    },
    fetch: async (path) => {
      calls.push(path);
      if (calls.length === 1) {
        return Response.json({ code: "SESSION_REFRESH_REQUIRED", message: "ログイン状態を更新してください。" }, { status: 401 });
      }
      return Response.json({ user: { id: "new-user" }, workspaces: [] });
    }
  });

  const payload = await api.requestJson("/api/session");

  assert.equal(payload.user.id, "new-user");
  assert.deepEqual(calls, ["/api/session", "/api/session"]);
});

test("失敗logout後の待機GETは新しい認証世代で1回だけrefreshを再調整する", async () => {
  const firstSessionResponse = deferred();
  const firstSessionStarted = deferred();
  const logoutRelease = deferred();
  const logoutStarted = deferred();
  const calls = [];
  let sessionCalls = 0;
  let refreshCalls = 0;
  const { api, lockCalls, storage } = createHarness({
    fetch: async (path, options = {}, meta) => {
      calls.push({ path, insideLock: meta.insideLock });
      if (path === "/api/auth/logout") {
        logoutStarted.resolve();
        await logoutRelease.promise;
        throw new Error("logout network failure");
      }
      if (path === "/api/auth/refresh") {
        refreshCalls += 1;
        return Response.json({ status: "ok" });
      }
      sessionCalls += 1;
      if (sessionCalls === 1) {
        firstSessionStarted.resolve();
        await firstSessionResponse.promise;
      }
      if (sessionCalls <= 2) {
        return Response.json({
          code: "SESSION_REFRESH_REQUIRED",
          message: "ログイン状態を更新してください。"
        }, { status: 401 });
      }
      return Response.json({ user: { id: "user-1" }, workspaces: [] });
    }
  });
  const versionKey = "meccha-manual-authentication-version";
  storage.set(versionKey, "before-failed-logout");
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  const readRequest = api.requestJson("/api/session");
  await firstSessionStarted.promise;
  const logoutRequest = api.logout();
  await logoutStarted.promise;
  firstSessionResponse.resolve();
  await waitForCondition(
    () => lockCalls.length === 2,
    "GETがlogoutの後ろでWeb Lockを待機する"
  );
  logoutRelease.resolve();

  await logoutRequest;
  const payload = await readRequest;

  assert.equal(payload.user.id, "user-1");
  assert.equal(refreshCalls, 1);
  assert.deepEqual(calls.map(({ path }) => path), [
    "/api/session",
    "/api/auth/logout",
    "/api/session",
    "/api/auth/refresh",
    "/api/session"
  ]);
  assert.notEqual(storage.get(versionKey), "before-failed-logout");
});

test("初回要求中に認証世代が変わった状態変更はrefreshも再送もしない", async () => {
  const calls = [];
  const { api } = createHarness({
    fetch: async (path, options, meta) => {
      calls.push(path);
      if (calls.length === 1) {
        meta.storage.set("meccha-manual-authentication-version", "other-user-login");
        return Response.json({ code: "SESSION_REFRESH_REQUIRED", message: "ログイン状態を更新してください。" }, { status: 401 });
      }
      throw new Error("状態変更要求を再送してはいけません");
    }
  });

  await assert.rejects(
    api.requestJson("/api/workspaces", { method: "POST", body: "{}" }),
    (error) => error.code === "AUTHENTICATION_CHANGED" && error.status === 409
  );
  assert.deepEqual(calls, ["/api/workspaces"]);
});

test("既知のセッションまたはAccess JWT 401だけを再ログイン状態として扱う", () => {
  const { api } = createHarness();

  assert.equal(api.isTerminalSessionError({ status: 401, code: "SESSION_EXPIRED" }), true);
  assert.equal(api.isTerminalSessionError({ status: 401, code: "SESSION_INVALID" }), true);
  assert.equal(api.isTerminalSessionError({ status: 401, code: "ACCESS_JWT_REQUIRED" }), true);
  assert.equal(api.isTerminalSessionError({ status: 401, code: "ACCESS_JWT_INVALID" }), true);
  assert.equal(api.isTerminalSessionError({ status: 403, code: "ACCESS_ACTOR_FORBIDDEN" }), false);
  assert.equal(api.isTerminalSessionError({ status: 503, code: "ACCESS_IDENTITY_UNAVAILABLE" }), false);
  assert.equal(api.isTerminalAccessAuthorizationError({ status: 403, code: "ACCESS_ACTOR_FORBIDDEN" }), true);
  assert.equal(api.isTerminalAccessAuthorizationError({ status: 403, code: "WORKSPACES_ACCESS_DENIED" }), false);
  assert.equal(api.isTerminalAccessAuthorizationError({ status: 503, code: "ACCESS_IDENTITY_UNAVAILABLE" }), false);
  assert.equal(api.isAccessReauthenticationError({ status: 401, code: "ACCESS_JWT_REQUIRED" }), true);
  assert.equal(api.isAccessReauthenticationError({ status: 401, code: "ACCESS_JWT_INVALID" }), true);
  assert.equal(api.isAccessReauthenticationError({ status: 401, code: "SESSION_EXPIRED" }), false);
  assert.equal(api.isTerminalSessionError({ status: 401, code: "INVALID_RESPONSE" }), false);
  assert.equal(api.isTerminalSessionError({ status: 401, code: "UNKNOWN_PROXY_ERROR" }), false);
  assert.equal(api.isTerminalSessionError({ status: 502, code: "SESSION_EXPIRED" }), false);
});

test("JSON以外のContent-Typeは本文がJSON形式でも拒否する", async () => {
  const { api } = createHarness({
    fetch: async () => new Response('{"user":{"id":"user-1"}}', {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });

  await assert.rejects(
    api.requestJson("/api/session", {}, false),
    (error) => error.code === "INVALID_RESPONSE" && error.status === 200
  );
});

test("ログイン入力の未入力とメール形式不正を日本語で区別する", () => {
  const { api } = createHarness();
  const form = {
    elements: {
      email: { value: "", validity: { typeMismatch: false } },
      password: { value: "", validity: {} }
    }
  };

  assert.equal(api.validateLoginForm(form), "メールアドレスを入力してください。");
  form.elements.email.value = "not-an-email";
  form.elements.email.validity.typeMismatch = true;
  form.elements.password.value = "password";
  assert.equal(api.validateLoginForm(form), "メールアドレスの形式を確認してください。");
  form.elements.email.value = "user@example.invalid";
  form.elements.email.validity.typeMismatch = false;
  form.elements.password.value = "";
  assert.equal(api.validateLoginForm(form), "パスワードを入力してください。");
  form.elements.password.value = "password";
  assert.equal(api.validateLoginForm(form), "");
});

test("ログイン入力エラーを該当欄へ関連付けて再送時に解除する", async () => {
  const { api, element } = createHarness();
  api.renderLogin();
  const form = element("login-form");
  const email = element("email");
  const password = element("password");
  email.value = "";
  email.validity = { typeMismatch: false };
  password.value = "";
  password.validity = {};
  form.elements.email = email;
  form.elements.password = password;

  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  assert.equal(email["aria-invalid"], "true");
  assert.equal(email["aria-describedby"], "login-message");
  assert.equal(password["aria-invalid"], undefined);

  email.listeners.get("input")();
  assert.equal(email["aria-invalid"], undefined);
  assert.equal(email["aria-describedby"], undefined);

  email.value = "user@example.invalid";
  password.value = "password";
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  assert.equal(email["aria-invalid"], undefined);
  assert.equal(email["aria-describedby"], undefined);
});

test("ログイン処理中状態を表示し完了後に解除する", async () => {
  const loginPending = deferred();
  const { api, element } = createHarness({
    fetch: async (path) => {
      if (path === "/api/auth/login") {
        await loginPending.promise;
        return Response.json({ user: { id: "user-1" } });
      }
      return Response.json({ user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] });
    }
  });
  api.renderLogin();
  const form = element("login-form");
  const button = element("login-form-button");
  form.elements.email.value = "user@example.invalid";
  form.elements.password.value = "password";

  const submit = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "ログイン中");
  assert.equal(form["aria-busy"], "true");
  loginPending.resolve();
  await submit;
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, "ログイン");
  assert.equal(form["aria-busy"], undefined);
});

test("障害画面の再読込は処理中表示にして多重操作を防ぐ", async () => {
  let releaseRequest;
  const requestPending = new Promise((resolve) => {
    releaseRequest = resolve;
  });
  const { api, element } = createHarness({
    fetch: async () => {
      await requestPending;
      return Response.json({ code: "UPSTREAM_UNAVAILABLE", message: "一時的な障害です。" }, { status: 503 });
    }
  });
  api.renderLoadFailure("読み込めませんでした", "時間をおいて再試行してください。");
  const retryButton = element("retry-button");

  const retry = retryButton.listeners.get("click")();
  assert.equal(retryButton.disabled, true);
  assert.equal(retryButton.textContent, "読み込み中");
  assert.equal(retryButton["aria-busy"], "true");
  releaseRequest();
  await retry;
});

test("ログインsubmit成功後にsessionを取得して所属workspaceを表示する", async () => {
  const calls = [];
  const { api, app, element } = createHarness({
    fetch: async (path) => {
      calls.push(path);
      if (path === "/api/auth/login") {
        return Response.json({ user: { id: "user-1", email: "user@example.invalid" } });
      }
      return Response.json({
        user: { id: "user-1", email: "user@example.invalid" },
        profile: null,
        workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales", status: "active" }]
      });
    }
  });
  api.renderLogin();
  const form = element("login-form");
  form.elements.email.value = "user@example.invalid";
  form.elements.password.value = "password";

  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.deepEqual(calls, ["/api/auth/login", "/api/session"]);
  assert.match(app.innerHTML, /class="shell"/);
  assert.match(app.innerHTML, /営業部/);
});

test("ログインsubmitの認証失敗は日本語エラーを表示してfocusする", async () => {
  const { api, element, focusedId } = createHarness({
    fetch: async () => Response.json({
      code: "LOGIN_FAILED",
      message: "メールアドレスまたはパスワードを確認して、もう一度ログインしてください。"
    }, { status: 400 })
  });
  api.renderLogin();
  const form = element("login-form");
  form.elements.email.value = "user@example.invalid";
  form.elements.password.value = "wrong-password";

  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.match(element("login-message").textContent, /メールアドレスまたはパスワード/);
  assert.equal(focusedId(), "login-message");
});

test("期限切れ表示から再ログインして利用を再開し新しい画面見出しへフォーカスする", async () => {
  let sessionRequests = 0;
  const { api, app, element, focusedId } = createHarness({
    fetch: async (path) => {
      if (path === "/api/auth/login") return Response.json({ user: { id: "user-1" } });
      sessionRequests += 1;
      if (sessionRequests === 1) {
        return Response.json({ code: "SESSION_EXPIRED", message: "セッションの有効期限が切れました。" }, { status: 401 });
      }
      return Response.json({
        user: { id: "user-1", email: "user@example.invalid" },
        workspaces: [{ name: "再開後ワークスペース", slug: "restored", status: "active" }]
      });
    }
  });

  await api.loadSession();
  const form = element("login-form");
  form.elements.email.value = "user@example.invalid";
  form.elements.password.value = "password";
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.match(app.innerHTML, /class="shell"/);
  assert.match(app.innerHTML, /再開後ワークスペース/);
  assert.equal(api.getCurrentSession().user.id, "user-1");
  assert.equal(focusedId(), "workspace-heading");
});

test("正常なsession取得で保護shellと所属ワークスペースを表示する", async () => {
  const { api, app } = createHarness({
    fetch: async () => Response.json({
      user: { id: "user-1", email: "user@example.invalid" },
      profile: null,
      workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales", status: "active", created_at: "2026-08-09T00:00:00Z" }]
    })
  });

  await api.loadSession();

  assert.match(app.innerHTML, /class="shell"/);
  assert.match(app.innerHTML, /user@example\.invalid/);
  assert.match(app.innerHTML, /営業部/);
  assert.equal(api.getCurrentSession().user.id, "user-1");
});

test("期限切れでは保護sessionを消去して警告へフォーカスする", async () => {
  const { api, app, focusedId } = createHarness({
    fetch: async () => Response.json({
      code: "SESSION_EXPIRED",
      message: "セッションの有効期限が切れました。"
    }, { status: 401 })
  });
  api.replaceCurrentSession({ user: { id: "old-user" }, workspaces: [{ name: "機密ワークスペース" }] });
  app.innerHTML = "機密ワークスペース";

  await api.loadSession();

  assert.equal(api.getCurrentSession(), null);
  assert.doesNotMatch(app.innerHTML, /機密ワークスペース/);
  assert.match(app.innerHTML, /セッションの有効期限が切れました/);
  assert.equal(focusedId(), "login-message");
});

test("エラー表示はalert領域へフォーカスを移す", () => {
  const { api, element, focusedId } = createHarness();
  api.setBox("login-message", "入力を確認してください。", "error");
  assert.equal(element("login-message").textContent, "入力を確認してください。");
  assert.equal(element("login-message").role, "alert");
  assert.equal(element("login-message")["aria-live"], "assertive");
  assert.equal(focusedId(), "login-message");
});

test("ログアウト通信失敗ではshellを維持して再試行を案内する", async () => {
  const { api, app, element } = createHarness({
    fetch: async () => {
      throw new Error("offline");
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await api.logout();

  assert.match(app.innerHTML, /class="login-screen"/);
  assert.equal(api.getCurrentSession(), null);
  assert.match(app.innerHTML, /ログアウトを完了できませんでした/);
  assert.match(app.innerHTML, /id="login-message" class="error-box show" role="alert" aria-live="assertive"/);
});

test("ログアウト成功で保護sessionを消去してログイン表示へ戻る", async () => {
  const { api, app, element } = createHarness({
    fetch: async () => Response.json({ status: "ok" })
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("logout-button").listeners.get("click")();

  assert.equal(api.getCurrentSession(), null);
  assert.match(app.innerHTML, /class="login-screen"/);
});

test("Access logoutの401は旧password画面へ戻らず再認証へ進める", async () => {
  const { api, app, element } = createHarness({
    fetch: async () => new Response("access expired", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("logout-button").listeners.get("click")();

  assert.equal(api.getCurrentSession(), null);
  assert.match(app.innerHTML, /再認証が必要です/);
  assert.doesNotMatch(app.innerHTML, /login-form|メールアドレスとパスワード/);
});

test("Access logout成功はpassword画面ではなくAccessログイン導線を表示する", async () => {
  const { api, app, element } = createHarness({
    fetch: async () => Response.json({ status: "ok" })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("logout-button").listeners.get("click")();

  assert.match(app.innerHTML, /ログアウトしました/);
  assert.match(app.innerHTML, /ログインし直す/);
  assert.doesNotMatch(app.innerHTML, /login-screen|login-form|メールアドレスとパスワード/);
});

test("product sessionはメール未設定を表示せずD1手順書surfaceへ遷移できる", () => {
  const session = {
    user: { id: "product-user-1" },
    workspaces: [],
    manuals: { status: "ready" },
    members: { status: "ready" },
    authMode: "product"
  };
  const { api, app } = createHarness();
  api.replaceCurrentSession(session);
  api.renderShell(session);

  assert.match(app.innerHTML, /ログイン中：アカウント/);
  assert.doesNotMatch(app.innerHTML, /メールアドレス未設定/);
  assert.match(app.innerHTML, /id="manual-nav-link"[^>]*href="\/manuals"/);
});

test("D1の参加先を選んでも一覧は自分の保存先を示し、管理者にだけ配布前の注意を示す", async () => {
  const workspace = { id: "11111111-1111-4111-8111-111111111111", name: "参加先", slug: "sales", status: "active", created_at: "2026-08-09T00:00:00Z" };
  for (const [authMode, role] of [["product", "owner"], ["access", "admin"], ["product", "viewer"], ["access", "editor"]]) {
    const me = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "自分", role, status: "active", joinedAt: workspace.created_at };
    const editor = { ...me, userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor" };
    const session = {
      user: { id: me.userId }, workspaces: [workspace], authMode, manuals: { status: "ready" }, members: { status: "ready" }
    };
    const calls = [];
    const harness = createHarness({ fetch: async path => {
      calls.push(path);
      return Response.json({ workspaceId: workspace.id, currentUserRole: role, members: [me, editor] });
    } });
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    await harness.element("members-reload-button").listeners.get("click")();
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");
    const html = harness.app.innerHTML;
    assert.match(html, /現在のワークスペース：参加先/u);
    assert.match(html, /id="manual-nav-link"[^>]*href="\/manuals"[^>]*>手順書<span class="nav-scope">自分の保存先/u);
    assert.deepEqual(calls, [`/api/workspaces/${workspace.id}/members`]);
    if (role === "owner" || role === "admin") {
      assert.match(html, /閲覧者も、ここに保存した原稿を読めます/u);
      assert.match(html, /共有を停止.*停止の完了を確認.*権限を戻すと、停止していないリンクが再び使える/u);
      assert.match(html, /リンクを発行した人か管理できる人に停止を依頼/u);
      assert.match(html, /id="member-shares">配布リンクを確認・停止/u);
      assert.equal(html.includes("退任時は新しい管理責任者に利用停止を依頼"), role === "owner");
      for (const action of role === "owner" ? ["save", "stop", "transfer"] : ["save", "stop"]) {
        assert.match(html, new RegExp(`id="member-${action}-${editor.userId}"[^>]*aria-describedby="member-handoff-note"`));
      }
    } else {
      assert.doesNotMatch(html, /member-add-form|member-handoff-note|member-shares|担当者を変更する前に/u);
    }
  }
});

test("product logoutはprovider設定を再利用してpassword formを表示しない", async () => {
  const session = {
    user: { id: "product-user-1" },
    workspaces: [],
    manuals: { status: "ready" },
    members: { status: "ready" },
    authMode: "product"
  };
  const harness = createHarness({
    fetch: async (path) => {
      if (path === "/api/session") return Response.json(session);
      if (path === "/api/auth/providers") return Response.json({ providers: { google: true, chatgpt: false }, password: false });
      if (path === "/api/auth/logout") return Response.json({ status: "ok" });
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  await harness.api.loadSession();
  harness.advanceTime(0);
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
  await harness.api.logout();
  harness.advanceTime(0);
  for (let index = 0; index < 6; index += 1) await Promise.resolve();

  assert.match(harness.app.innerHTML, /id="login-form"[^>]*hidden/);
  assert.doesNotMatch(harness.app.innerHTML, /メールアドレスとパスワードを入力してください/);
  assert.doesNotMatch(harness.app.innerHTML, /class="auth-divider"/);
});

test("Access logout中の兄弟タブはsessionを再取得せず遅着成功でも保護shellを復活させない", async () => {
  const versionKey = "meccha-manual-authentication-version";
  const logoutStarted = deferred();
  const logoutResponse = deferred();
  const source = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path !== "/api/auth/logout") throw new Error(`unexpected source fetch: ${path}`);
      logoutStarted.resolve();
      return logoutResponse.promise;
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "機密ワークスペース", slug: "secret", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);
  const logoutRequest = source.element("logout-button").listeners.get("click")();
  await logoutStarted.promise;

  const startMessage = source.broadcastMessages[0].message;
  assert.equal(startMessage.reason, "reauthentication-required");
  const delayedSession = deferred();
  const sessionStarted = deferred();
  let sessionCalls = 0;
  const sibling = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path !== "/api/session") throw new Error(`unexpected sibling fetch: ${path}`);
      sessionCalls += 1;
      sessionStarted.resolve();
      return delayedSession.promise;
    }
  });
  sibling.storage.set(versionKey, startMessage.version);
  sibling.api.replaceCurrentSession(session);
  sibling.api.renderShell(session);
  const pendingSession = sibling.api.loadSession();
  await sessionStarted.promise;

  sibling.emitBroadcast(startMessage);
  assert.match(sibling.app.innerHTML, /再認証が必要です/);
  assert.equal(sessionCalls, 1);
  sibling.emitBroadcast({ type: "authentication-changed", version: startMessage.version });
  assert.equal(sessionCalls, 1);

  delayedSession.resolve(Response.json(session));
  await pendingSession;
  assert.match(sibling.app.innerHTML, /再認証が必要です/);
  assert.doesNotMatch(sibling.app.innerHTML, /機密ワークスペース|secret/);

  logoutResponse.resolve(Response.json({ status: "ok", redirectUrl: "/cdn-cgi/access/logout" }));
  await logoutRequest;
  assert.deepEqual(source.locationAssignments, ["/cdn-cgi/access/logout"]);
  assert.equal(source.broadcastMessages.length, 2);
  assert.equal(source.broadcastMessages[1].message.version, startMessage.version);
  assert.equal(source.broadcastMessages[1].message.reason, "reauthentication-required");
});

test("Access logoutはlock待機前に同じversionの再認証要求を通知する", async () => {
  const logoutStarted = deferred();
  const logoutResponse = deferred();
  const source = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path !== "/api/auth/logout") throw new Error(`unexpected source fetch: ${path}`);
      logoutStarted.resolve();
      return logoutResponse.promise;
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);

  const logoutRequest = source.api.logout();
  assert.equal(source.broadcastMessages.length, 1);
  const startMessage = source.broadcastMessages[0].message;
  assert.equal(startMessage.reason, "reauthentication-required");
  assert.equal(typeof startMessage.version, "string");
  await logoutStarted.promise;
  assert.equal(source.broadcastMessages.length, 1);

  logoutResponse.resolve(Response.json({ status: "ok", redirectUrl: "/cdn-cgi/access/logout" }));
  await logoutRequest;
  assert.equal(source.broadcastMessages.length, 2);
  assert.equal(source.broadcastMessages[1].message.version, startMessage.version);
  assert.equal(source.broadcastMessages[1].message.reason, "reauthentication-required");
});

test("Access logoutのlock待機中も開始通知を先に送り、完了通知は同じversionを維持する", async () => {
  const logoutResponse = deferred();
  const source = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path === "/api/auth/logout") {
        return logoutResponse.promise;
      }
      throw new Error(`unexpected source fetch: ${path}`);
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);

  const lockRelease = deferred();
  const heldLock = source.holdAuthenticationLock(() => lockRelease.promise);
  await waitForCondition(() => source.lockCalls.length === 1, "先行lockを取得できませんでした");
  const logoutRequest = source.api.logout();

  assert.equal(source.broadcastMessages.length, 1);
  const startMessage = source.broadcastMessages[0].message;
  assert.equal(startMessage.reason, "reauthentication-required");
  assert.equal(source.lockCalls.length, 2);

  logoutResponse.resolve(Response.json({ status: "ok", redirectUrl: "/cdn-cgi/access/logout" }));
  lockRelease.resolve();
  await heldLock;
  await logoutRequest;

  assert.equal(source.broadcastMessages.length, 2);
  assert.equal(source.broadcastMessages[1].message.version, startMessage.version);
});

test("Access logout待機中に新version loginが先行したら古いlogoutを送らずAccess sessionを再取得する", async () => {
  let lockCount = 0;
  const calls = [];
  const source = createHarness({
    enableBroadcast: true,
    beforeLock(storage) {
      lockCount += 1;
      if (lockCount === 2) storage.set("meccha-manual-authentication-version", "new-login");
    },
    fetch: async (path) => {
      calls.push(path);
      if (path === "/api/session") {
        return Response.json({
          user: { id: "new-user", email: "new@example.invalid" },
          workspaces: [],
          manuals: { status: "migration" },
          members: { status: "migration" },
          authMode: "access"
        });
      }
      throw new Error("先行login後に古いlogoutを送ってはいけません");
    }
  });
  const session = {
    user: { id: "old-user", email: "old@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);

  const lockRelease = deferred();
  const heldLock = source.holdAuthenticationLock(() => lockRelease.promise);
  await waitForCondition(() => lockCount === 1, "先行lockを取得できませんでした");
  const logoutRequest = source.api.logout();
  assert.equal(source.broadcastMessages.length, 1);
  lockRelease.resolve();
  await heldLock;
  await logoutRequest;

  assert.deepEqual(calls, ["/api/session"]);
  assert.equal(source.api.getCurrentSession().user.id, "new-user");
  assert.match(source.app.innerHTML, /new@example\.invalid/);
});

test("lock APIなしでもAccess logoutの開始通知はlock待機前に送る", async () => {
  const source = createHarness({
    enableBroadcast: true,
    disableLocks: true,
    fetch: async () => Response.json({ status: "ok" })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);

  await source.api.logout();

  assert.equal(source.broadcastMessages.length, 1);
  assert.equal(source.broadcastMessages[0].message.reason, "reauthentication-required");
  assert.match(source.app.innerHTML, /安全に続行できません|ログアウトを完了できませんでした/);
});

test("Access logoutのversion保存に失敗してもversionなしの再認証通知を送る", async () => {
  const source = createHarness({
    enableBroadcast: true,
    localStorageSetThrows: true,
    fetch: async () => Response.json({ status: "ok" })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  source.api.replaceCurrentSession(session);
  source.api.renderShell(session);

  await source.api.logout();

  assert.equal(source.broadcastMessages.length, 1);
  assert.equal(source.broadcastMessages[0].message.reason, "reauthentication-required");
  assert.equal(source.broadcastMessages[0].message.version, undefined);
});

test("Access logoutの401・503・通信失敗でも兄弟タブ保護通知を同じversionで維持する", async () => {
  for (const [label, response] of [
    ["401", Response.json({ code: "ACCESS_JWT_INVALID", message: "認証状態を確認できませんでした。" }, { status: 401 })],
    ["503", Response.json({ code: "ACCESS_IDENTITY_UNAVAILABLE", message: "認証サービスを利用できません。" }, { status: 503 })],
    ["network", new Error("offline")]
  ]) {
    const source = createHarness({
      enableBroadcast: true,
      fetch: async () => {
        if (response instanceof Error) throw response;
        return response;
      }
    });
    const session = {
      user: { id: "user-1", email: "user@example.invalid" },
      workspaces: [],
      manuals: { status: "migration" },
      members: { status: "migration" },
      authMode: "access"
    };
    source.api.replaceCurrentSession(session);
    source.api.renderShell(session);

    await source.api.logout();

    assert.equal(source.broadcastMessages.length, 2, label);
    assert.equal(source.broadcastMessages[0].message.reason, "reauthentication-required", label);
    assert.equal(source.broadcastMessages[1].message.reason, "reauthentication-required", label);
    assert.equal(source.broadcastMessages[1].message.version, source.broadcastMessages[0].message.version, label);
  }
});

test("Access logoutの一時失敗はpassword画面を出さず再試行可能な障害画面に分類する", async () => {
  const { api, app, element } = createHarness({
    fetch: async () => Response.json({ code: "ACCESS_IDENTITY_UNAVAILABLE", message: "認証サービスを利用できません。" }, { status: 503 })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("logout-button").listeners.get("click")();

  assert.match(app.innerHTML, /ログアウトを完了できませんでした/);
  assert.match(app.innerHTML, /id="retry-button"/);
  assert.doesNotMatch(app.innerHTML, /login-form|メールアドレスとパスワード/);
});

test("ログアウト処理中状態を表示し完了後に解除する", async () => {
  const logoutPending = deferred();
  const { api, app, element } = createHarness({
    fetch: async () => {
      await logoutPending.promise;
      return Response.json({ status: "ok" });
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const button = element("logout-button");

  const logoutRequest = button.listeners.get("click")();
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "ログアウト中");
  assert.equal(button["aria-busy"], "true");
  assert.equal(api.getCurrentSession(), null);
  assert.match(app.innerHTML, /class="login-screen"/);
  logoutPending.resolve();
  await logoutRequest;
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, "ログアウト");
  assert.equal(button["aria-busy"], undefined);
});

test("LOGOUT_REVOKE_FAILEDでも保護sessionを消去して警告付きログインを表示する", async () => {
  const { api, app, element, focusedId } = createHarness({
    fetch: async () => Response.json({
      code: "LOGOUT_REVOKE_FAILED",
      message: "この端末のログイン情報は削除しましたが、認証サーバー側のログアウトを確認できませんでした。"
    }, { status: 502 })
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("logout-button").listeners.get("click")();

  assert.equal(api.getCurrentSession(), null);
  assert.match(app.innerHTML, /認証サーバー側のログアウトを確認できません/);
  assert.equal(focusedId(), "login-message");
});

test("refreshにWeb Lockを使えないブラウザはサーバー障害と誤表示しない", async () => {
  const { api, app } = createHarness({
    disableLocks: true,
    fetch: async () => Response.json({
      code: "SESSION_REFRESH_REQUIRED",
      message: "ログイン状態を更新してください。"
    }, { status: 401 })
  });

  await api.loadSession();

  assert.match(app.innerHTML, /このブラウザでは安全に続行できません/);
  assert.doesNotMatch(app.innerHTML, /サーバーに接続できません/);
  assert.match(app.innerHTML, /最新版のChrome/);
});

test("現在workspaceは最新のactive所属一覧にあるIDだけを復元する", () => {
  const { api, sessionStorageValues } = createHarness();
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [
      { id: "workspace-1", name: "営業部", status: "active" },
      { id: "workspace-2", name: "停止中", status: "suspended" }
    ]
  };

  sessionStorageValues.set("meccha-manual-current-workspace", JSON.stringify({
    userId: "user-1",
    workspaceId: "other-tenant-workspace"
  }));
  const selected = api.resolveCurrentWorkspace(session);

  assert.equal(selected.id, "workspace-1");
  assert.deepEqual(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")), {
    userId: "user-1",
    workspaceId: "workspace-1"
  });
});

test("別ユーザーのworkspace選択は復元せず最新所属の先頭へ置き換える", () => {
  const { api, sessionStorageValues } = createHarness();
  sessionStorageValues.set("meccha-manual-current-workspace", JSON.stringify({
    userId: "old-user",
    workspaceId: "old-workspace"
  }));
  const selected = api.resolveCurrentWorkspace({
    user: { id: "new-user" },
    workspaces: [{ id: "new-workspace", name: "新しい所属", status: "active" }]
  });

  assert.equal(selected.id, "new-workspace");
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")).userId, "new-user");
});

test("workspace選択操作はactive所属だけをタブ内へ保存する", () => {
  const { api, sessionStorageValues } = createHarness();
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [
      { id: "workspace-1", name: "営業部", status: "active" },
      { id: "workspace-2", name: "開発部", status: "active" }
    ]
  };
  api.replaceCurrentSession(session);
  api.selectCurrentWorkspace({ currentTarget: { value: "workspace-2" } });

  assert.deepEqual(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")), {
    userId: "user-1",
    workspaceId: "workspace-2"
  });
});

test("workspace作成中は多重送信を防ぎ成功後に現在sessionだけを再取得する", async () => {
  const createResponse = deferred();
  const calls = [];
  const { api, element, app } = createHarness({
    fetch: async (path, options = {}) => {
      calls.push({ path, method: options.method ?? "GET" });
      if (path === "/api/workspaces") return createResponse.promise;
      if (path === "/api/session") {
        return Response.json({
          user: { id: "user-1", email: "user@example.invalid" },
          workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10" }]
        });
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };
  const button = form.querySelector("button");

  const pending = api.createWorkspace({ preventDefault() {}, currentTarget: form });
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "作成中");
  assert.equal(form["aria-busy"], "true");
  createResponse.resolve(Response.json({ workspaceId: "11111111-1111-4111-8111-111111111111" }, { status: 201 }));
  await pending;

  assert.deepEqual(calls, [
    { path: "/api/workspaces", method: "POST" },
    { path: "/api/session", method: "GET" }
  ]);
  assert.match(app.innerHTML, /ワークスペースを作成しました/);
  assert.match(app.innerHTML, /営業部/);
});

test("workspace作成確定後の一覧再取得失敗は作成失敗と表示しない", async () => {
  const { api, element, app } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") return Response.json({ workspaceId: "11111111-1111-4111-8111-111111111111" }, { status: 201 });
      if (path === "/api/session") throw new Error("offline");
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  await api.createWorkspace({ preventDefault() {}, currentTarget: form });

  assert.match(app.innerHTML, /ワークスペースは作成されました/);
  assert.match(app.innerHTML, /一覧を更新/);
  assert.doesNotMatch(app.innerHTML, /ワークスペースを作成できませんでした/);
});

test("workspace作成入力を日本語で検証し該当欄へ関連付ける", () => {
  const { api, element } = createHarness();
  const form = element("workspace-form");
  form.elements.name = element("workspace-name");
  form.elements.slug = element("workspace-slug");
  form.elements.name.value = "";
  form.elements.slug.value = "Invalid Slug";

  let error = api.validateWorkspaceForm(form);
  api.updateWorkspaceFieldErrors(form, error);
  assert.match(error.message, /ワークスペース名/);
  assert.equal(form.elements.name["aria-invalid"], "true");
  assert.match(form.elements.name["aria-describedby"], /workspace-message/);

  form.elements.name.value = "営業部";
  error = api.validateWorkspaceForm(form);
  api.updateWorkspaceFieldErrors(form, error);
  assert.match(error.message, /URL用ID/);
  assert.equal(form.elements.name["aria-invalid"], undefined);
  assert.equal(form.elements.slug["aria-invalid"], "true");
});

test("workspace名の64文字上限はUnicode code pointで検証する", () => {
  const { api } = createHarness();
  const form = {
    elements: {
      name: { value: "😀".repeat(64) },
      slug: { value: "emoji-team" }
    }
  };
  assert.equal(api.validateWorkspaceForm(form), null);
  form.elements.name.value = "😀".repeat(65);
  assert.match(api.validateWorkspaceForm(form).message, /1〜64文字/);
});

test("workspace名入力欄はfocusを保ってUnicode code point単位で64文字へ制限する", () => {
  const { api, element, focusedId } = createHarness();
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const field = element("workspace-name");
  field.value = "😀".repeat(65);
  field.focus();

  field.listeners.get("input")({ currentTarget: field });

  assert.equal(Array.from(field.value).length, 64);
  assert.equal(field.value, "😀".repeat(64));
  assert.equal(field["aria-invalid"], "true");
  assert.equal(field["aria-describedby"], "workspace-message");
  assert.equal(element("workspace-message").role, "alert");
  assert.equal(element("workspace-message")["aria-live"], "assertive");
  assert.equal(element("workspace-message").textContent, "ワークスペース名は64文字以内で入力してください。");
  assert.equal(focusedId(), "workspace-name");

  field.value = "😀".repeat(64);
  field.listeners.get("input")({ currentTarget: field });
  assert.equal(element("workspace-message").textContent, "");
  assert.doesNotMatch(element("workspace-message").className, /show/);
});

test("workspace名入力欄はtrim後64 code pointなら前後空白を含んでも欠損させない", () => {
  const { api, element } = createHarness();
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const field = element("workspace-name");
  const validWithWhitespace = "  " + "😀".repeat(64) + "  ";
  field.value = validWithWhitespace;

  field.listeners.get("input")();

  assert.equal(field.value, validWithWhitespace);
});

test("workspace名の日本語IME変換中は確定までcode point制限を待つ", () => {
  const { api, element, focusedId } = createHarness();
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const field = element("workspace-name");
  field.focus();
  field.listeners.get("compositionstart")();
  field.value = "😀".repeat(65);

  field.listeners.get("input")();
  assert.equal(Array.from(field.value).length, 65);
  assert.equal(focusedId(), "workspace-name");

  field.listeners.get("compositionend")();
  assert.equal(Array.from(field.value).length, 64);
  assert.equal(focusedId(), "workspace-name");
});

test("workspace slug入力欄はtrim後63文字を許可し64文字目だけを制限する", () => {
  const { api, element, focusedId } = createHarness();
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const field = element("workspace-slug");
  field.setAttribute("aria-describedby", "workspace-slug-help");
  field.focus();
  const validWithWhitespace = "  " + "a".repeat(63) + "  ";
  field.value = validWithWhitespace;
  field.listeners.get("input")();
  assert.equal(field.value, validWithWhitespace);

  field.value = "  " + "a".repeat(64) + "  ";
  field.listeners.get("input")();
  assert.equal(field.value, validWithWhitespace);
  assert.equal(field["aria-invalid"], "true");
  assert.equal(field["aria-describedby"], "workspace-slug-help workspace-message");
  assert.equal(focusedId(), "workspace-slug");

  field.value = validWithWhitespace;
  field.listeners.get("input")();
  assert.equal(field["aria-invalid"], undefined);
  assert.equal(field["aria-describedby"], "workspace-slug-help");
  assert.equal(element("workspace-message").textContent, "");
  assert.doesNotMatch(element("workspace-message").className, /show/);
});

test("workspace上限エラーは共有メッセージを現在の入力欄だけへ関連付ける", () => {
  const { api, element } = createHarness();
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const nameField = element("workspace-name");
  const slugField = element("workspace-slug");
  slugField.setAttribute("aria-describedby", "workspace-slug-help");

  slugField.value = "a".repeat(64);
  slugField.listeners.get("input")();
  assert.equal(slugField["aria-describedby"], "workspace-slug-help workspace-message");

  nameField.value = "😀".repeat(65);
  nameField.listeners.get("input")();
  assert.equal(nameField["aria-invalid"], "true");
  assert.equal(nameField["aria-describedby"], "workspace-message");
  assert.equal(slugField["aria-invalid"], undefined);
  assert.equal(slugField["aria-describedby"], "workspace-slug-help");
  assert.match(element("workspace-message").textContent, /ワークスペース名/);

  slugField.value = "a".repeat(64);
  slugField.listeners.get("input")();
  assert.equal(nameField["aria-invalid"], undefined);
  assert.equal(nameField["aria-describedby"], undefined);
  assert.equal(slugField["aria-invalid"], "true");
  assert.equal(slugField["aria-describedby"], "workspace-slug-help workspace-message");
  assert.match(element("workspace-message").textContent, /URL用ID/);
});

test("sessionStorageが使えなくても選択したworkspaceを現在タブで維持する", () => {
  const { api, sessionStorage } = createHarness();
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [
      { id: "workspace-1", name: "営業部", status: "active" },
      { id: "workspace-2", name: "開発部", status: "active" }
    ]
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  sessionStorage.getItem = () => { throw new Error("blocked"); };
  sessionStorage.setItem = () => { throw new Error("blocked"); };

  api.selectCurrentWorkspace({ currentTarget: { value: "workspace-2" } });

  assert.equal(api.resolveCurrentWorkspace(session).id, "workspace-2");
});

test("active所属がなくなったら保存済みworkspace選択を削除する", () => {
  const { api, sessionStorageValues } = createHarness();
  sessionStorageValues.set("meccha-manual-current-workspace", JSON.stringify({ userId: "user-1", workspaceId: "workspace-1" }));
  const selected = api.resolveCurrentWorkspace({
    user: { id: "user-1" },
    workspaces: [{ id: "workspace-1", name: "停止中", status: "suspended" }]
  });
  assert.equal(selected, null);
  assert.equal(sessionStorageValues.has("meccha-manual-current-workspace"), false);
});

test("一覧更新失敗では表示済み一覧・選択・入力内容を保持する", async () => {
  const request = deferred();
  const { api, element, app } = createHarness({
    fetch: () => request.promise
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales", status: "active", created_at: "2026-08-10" }]
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "入力途中の名前" };
  form.elements.slug = { value: "draft-slug" };

  const refresh = api.reloadWorkspaces({ currentTarget: element("reload-button") });
  form.elements.name.value = "再入力した名前";
  form.elements.slug.value = "updated-slug";
  request.reject(new Error("offline"));
  await refresh;

  assert.match(app.innerHTML, /営業部/);
  assert.match(app.innerHTML, /表示中の一覧は更新前/);
  assert.equal(form.elements.name.value, "再入力した名前");
  assert.equal(form.elements.slug.value, "updated-slug");
});

test("legacy session modeの非JSON 401はAccess再認証へ正規化しない", async () => {
  const { api } = createHarness({
    fetch: async () => new Response("expired", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });

  await assert.rejects(
    api.requestJson("/api/session", {}, false),
    (error) => error.code === "INVALID_RESPONSE" && error.status === 401
  );
});

test("Access modeのAJAX非JSON 401は再認証導線へ正規化する", async () => {
  let requestedWith = "";
  const harness = createHarness({
    fetch: async (path, options = {}) => {
      requestedWith = options.headers?.["X-Requested-With"] || "";
      return new Response("access expired", {
        status: 401,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "Access workspace", slug: "access", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.equal(requestedWith, "XMLHttpRequest");
  assert.match(harness.app.innerHTML, /再認証が必要です|ログインし直す/);
  assert.doesNotMatch(harness.app.innerHTML, /login-form|Access workspace/);
});

test("Access modeのJSON 401 codeなしも旧シェルを残さず再認証へ進める", async () => {
  const harness = createHarness({
    fetch: async () => Response.json({ message: "unauthorized" }, { status: 401 })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "Access workspace", slug: "access", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.equal(harness.api.getCurrentSession(), null);
  assert.match(harness.app.innerHTML, /再認証が必要です/);
  assert.doesNotMatch(harness.app.innerHTML, /Access workspace|login-form/);
});

test("Access終端401は認証世代を更新して兄弟タブへ一度だけ通知する", async () => {
  const versionKey = "meccha-manual-authentication-version";
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async () => new Response("access expired", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "Access workspace", slug: "access", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.storage.set(versionKey, "before-access-expiry");
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.notEqual(harness.storage.get(versionKey), "before-access-expiry");
  assert.equal(harness.broadcastMessages.length, 1);
  assert.equal(harness.broadcastMessages[0].message.type, "authentication-changed");
  assert.equal(harness.broadcastMessages[0].message.reason, "reauthentication-required");
  assert.equal(harness.broadcastMessages[0].message.version, harness.storage.get(versionKey));
  assert.match(harness.app.innerHTML, /再認証が必要です/);
});

test("Access終端401の兄弟タブ再取得は同じ認証世代を再通知しない", async () => {
  const versionKey = "meccha-manual-authentication-version";
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async () => new Response("access expired", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "Access workspace", slug: "access", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.storage.set(versionKey, "sibling-expired");
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  harness.emitBroadcast({
    type: "authentication-changed",
    version: "sibling-expired",
    reason: "reauthentication-required"
  });
  await waitForCondition(() => /再認証が必要です/.test(harness.app.innerHTML), "兄弟タブの再認証画面へ遷移する");

  assert.equal(harness.broadcastMessages.length, 0);
  assert.equal(harness.storage.get(versionKey), "sibling-expired");
});

test("Access終端通知後の兄弟タブ遅着成功は保護shellを復活させない", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const delayedMembers = deferred();
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path) => path.includes("/members")
      ? delayedMembers.promise
      : Response.json({ user: { id: "user-1" }, workspaces: [] })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: workspaceId, name: "機密ワークスペース", slug: "secret", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.storage.set("meccha-manual-authentication-version", "sibling-expired");
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const membersRequest = harness.api.loadWorkspaceMembers(workspaceId);
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loading", "メンバー取得が開始されませんでした");

  harness.emitBroadcast({
    type: "authentication-changed",
    version: "sibling-expired",
    reason: "reauthentication-required"
  });
  assert.match(harness.app.innerHTML, /再認証が必要です/);
  delayedMembers.resolve(Response.json({
    workspaceId,
    currentUserRole: "owner",
    members: [{ userId: "user-1", displayName: "機密メンバー", role: "owner", status: "active", joinedAt: "2026-09-10T00:00:00Z" }]
  }));
  await membersRequest;

  assert.match(harness.app.innerHTML, /再認証が必要です/);
  assert.doesNotMatch(harness.app.innerHTML, /機密メンバー|機密ワークスペース|secret/);
});

test("localStorage失敗時も元のAccess401を維持し現在タブを再認証へ送る", async () => {
  const harness = createHarness({
    enableBroadcast: true,
    localStorageSetThrows: true,
    fetch: async () => new Response("access expired", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "Access workspace", slug: "access", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.match(harness.app.innerHTML, /再認証が必要です/);
  assert.equal(harness.broadcastMessages.length, 1);
  assert.equal(harness.broadcastMessages[0].message.reason, "reauthentication-required");
});

test("versionなしのAccess logout通知後は通常通知と遅着sessionで保護shellを復活させず、新version loginは受け入れる", async () => {
  const calls = [];
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      calls.push(path);
      return Response.json({ user: { id: "new-user", email: "new@example.invalid" }, workspaces: [] });
    }
  });
  const session = {
    user: { id: "old-user", email: "old@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "機密ワークスペース", slug: "secret", status: "active" }],
    manuals: { status: "migration" },
    members: { status: "migration" },
    authMode: "access"
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  harness.emitBroadcast({ type: "authentication-changed", reason: "reauthentication-required" });
  assert.match(harness.app.innerHTML, /再認証が必要です/);
  harness.emitBroadcast({ type: "authentication-changed" });
  assert.equal(calls.length, 0);
  assert.match(harness.app.innerHTML, /再認証が必要です/);
  assert.doesNotMatch(harness.app.innerHTML, /機密ワークスペース|secret/);

  harness.storage.set("meccha-manual-authentication-version", "new-login");
  harness.emitBroadcast({ type: "authentication-changed", version: "new-login" });
  await waitForCondition(() => calls.length === 1, "新version loginのsession再取得が開始されませんでした");
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(harness.app.innerHTML, /new@example\.invalid/);
});

test("versionless Access terminal notification blocks a stale versioned ordinary notification", async () => {
  const calls = [];
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      calls.push(path);
      return Response.json({ user: { id: "old-user", email: "old@example.invalid" }, workspaces: [] });
    }
  });
  harness.storage.set("meccha-manual-authentication-version", "old-version");
  const session = { user: { id: "old-user", email: "old@example.invalid" }, workspaces: [] };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  harness.emitBroadcast({ type: "authentication-changed", reason: "reauthentication-required" });
  harness.emitBroadcast({ type: "authentication-changed", version: "old-version" });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(calls.length, 0);
  assert.match(harness.app.innerHTML, /access-reauthentication/);
});

test("versionless Access terminal notification remains protective when storage is unavailable", async () => {
  const calls = [];
  const harness = createHarness({
    enableBroadcast: true,
    localStorageSetThrows: true,
    fetch: async (path) => {
      calls.push(path);
      return Response.json({ user: { id: "old-user", email: "old@example.invalid" }, workspaces: [] });
    }
  });
  const session = { user: { id: "old-user", email: "old@example.invalid" }, workspaces: [] };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  harness.emitBroadcast({ type: "authentication-changed", reason: "reauthentication-required" });
  harness.emitBroadcast({ type: "authentication-changed", version: "old-version" });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(calls.length, 0);
  assert.match(harness.app.innerHTML, /access-reauthentication/);
});

test("古い認証versionの通知は新しいlogin状態を壊さない", () => {
  const calls = [];
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      calls.push(path);
      return Response.json({ user: { id: "new-user" }, workspaces: [] });
    }
  });
  harness.storage.set("meccha-manual-authentication-version", "new-login");
  const session = { user: { id: "new-user", email: "new@example.invalid" }, workspaces: [] };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  harness.emitBroadcast({ type: "authentication-changed", version: "old-logout" });

  assert.equal(calls.length, 0);
  assert.match(harness.app.innerHTML, /new@example\.invalid/);
});

test("Access JWT終端401の一覧更新では旧シェルを破棄し、遅着応答も復元しない", async () => {
  for (const terminalCode of ["ACCESS_JWT_REQUIRED", "ACCESS_JWT_INVALID"]) {
    const workspaceId = "11111111-1111-4111-8111-111111111111";
    const delayedMembers = deferred();
    const harness = createHarness({
      fetch: async (path) => {
        if (path.includes("/members")) return delayedMembers.promise;
        if (path === "/api/session") {
          return Response.json({ code: terminalCode, message: "認証情報を確認できませんでした。" }, { status: 401 });
        }
        throw new Error(`unexpected fetch: ${path}`);
      }
    });
    const session = {
      user: { id: "user-1", email: "user@example.invalid" },
      workspaces: [{ id: workspaceId, name: "機密ワークスペース", slug: "secret", status: "active" }],
      manuals: { status: "migration" },
      members: { status: "migration" },
      authMode: "access"
    };
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    const membersRequest = harness.api.loadWorkspaceMembers(workspaceId);
    await waitForCondition(
      () => harness.api.getWorkspaceMembersState()?.status === "loading",
      `${terminalCode}:メンバー取得が開始されませんでした`
    );

    await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

    assert.equal(harness.api.getCurrentSession(), null, terminalCode);
    assert.match(harness.app.innerHTML, /再認証が必要です/, terminalCode);
    assert.match(harness.app.innerHTML, /href="\/"[^>]*>ログインし直す/, terminalCode);
    assert.doesNotMatch(harness.app.innerHTML, /login-form|メールアドレスとパスワード/, terminalCode);
    assert.doesNotMatch(harness.app.innerHTML, /機密ワークスペース|secret/, terminalCode);

    delayedMembers.resolve(Response.json({
      workspaceId,
      currentUserRole: "owner",
      members: [{ userId: "user-1", displayName: "機密メンバー", role: "owner", status: "active", joinedAt: "2026-09-09T00:00:00Z" }]
    }));
    await membersRequest;
    assert.match(harness.app.innerHTML, /再認証が必要です/, terminalCode);
    assert.doesNotMatch(harness.app.innerHTML, /機密メンバー|機密ワークスペース/, terminalCode);
  }
});

test("Access認証の一時503では旧シェルと入力を保持し、再試行で一覧を更新できる", async () => {
  let sessionCalls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      if (path !== "/api/session") throw new Error(`unexpected fetch: ${path}`);
      sessionCalls += 1;
      if (sessionCalls === 1) {
        return Response.json({ code: "ACCESS_IDENTITY_UNAVAILABLE", message: "認証サービスを利用できません。" }, { status: 503 });
      }
      return Response.json({
        user: { id: "user-1", email: "user@example.invalid" },
        workspaces: [{ id: "workspace-2", name: "更新後ワークスペース", slug: "updated", status: "active" }]
      });
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "表示中ワークスペース", slug: "current", status: "active" }]
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const form = harness.element("workspace-form");
  form.elements.name = { value: "入力途中の名前" };
  form.elements.slug = { value: "draft-slug" };

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.match(harness.app.innerHTML, /表示中ワークスペース|表示中の一覧は更新前/);
  assert.equal(form.elements.name.value, "入力途中の名前");
  assert.equal(form.elements.slug.value, "draft-slug");
  assert.match(harness.app.innerHTML, /一覧を更新/);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });
  assert.match(harness.app.innerHTML, /更新後ワークスペース/);
});

test("Access actor拒否403は再認証や一時保持へ混同せず旧シェルを破棄する", async () => {
  const harness = createHarness({
    fetch: async () => Response.json({ code: "ACCESS_ACTOR_FORBIDDEN", message: "この操作を行う権限がありません。" }, { status: 403 })
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "停止済みワークスペース", slug: "disabled", status: "active" }]
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.equal(harness.api.getCurrentSession(), null);
  assert.match(harness.app.innerHTML, /ワークスペースを表示できません|もう一度読み込む/);
  assert.doesNotMatch(harness.app.innerHTML, /停止済みワークスペース|disabled|class="login-screen"/);
});

test("共通一覧更新が403なら確認済み権限・メンバー・管理UIを破棄する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  const session = {
    user: { id: owner.userId },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  let calls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      calls += 1;
      if (path.includes("/members")) return Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] });
      return Response.json({ code: "WORKSPACES_ACCESS_DENIED", message: "権限を確認できませんでした。" }, { status: 403 });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");
  assert.match(harness.app.innerHTML, /現在の権限：管理責任者|member-add-form/);

  await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });

  assert.ok(calls >= 2);
  assert.equal(harness.api.getWorkspaceMembersState().status, "error");
  assert.match(harness.app.innerHTML, /現在の権限：確認できません/);
  assert.doesNotMatch(harness.app.innerHTML, /現在の権限：管理責任者|member-add-form|権限を保存|利用を停止/);
});

test("メンバー変更中の共通一覧403後は遅着したPATCH結果で管理UIを復元しない", async () => {
  for (const patchResult of ["success", "bad-request"]) {
    const workspaceId = "11111111-1111-4111-8111-111111111111";
    const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
    const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
    const session = {
      user: { id: owner.userId },
      workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
    };
    const patchResponse = deferred();
    let memberFetches = 0;
    const harness = createHarness({
      fetch: async (path, options = {}) => {
        if (options.method === "PATCH") return patchResponse.promise;
        if (path.includes("/members")) {
          memberFetches += 1;
          return Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] });
        }
        return Response.json({ code: "WORKSPACES_ACCESS_DENIED", message: "権限を確認できませんでした。" }, { status: 403 });
      }
    });
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    await harness.element("members-reload-button").listeners.get("click")();
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");
    harness.element(`member-role-${editor.userId}`).value = "viewer";
    const changing = harness.api.updateWorkspaceMemberFromUi(editor.userId, false);
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "saving", "保存中になりませんでした");

    await harness.api.reloadWorkspaces({ currentTarget: harness.element("reload-button") });
    patchResponse.resolve(patchResult === "success"
      ? Response.json({ member: { ...editor, role: "viewer", status: "active" } })
      : Response.json({ code: "WORKSPACE_MEMBER_CHANGE_INVALID", message: "変更を受け付けられませんでした。" }, { status: 400 }));
    await changing;

    assert.equal(memberFetches, 1, patchResult);
    assert.equal(harness.api.getWorkspaceMembersState().status, "error", patchResult);
    assert.match(harness.app.innerHTML, /現在の権限：確認できません/);
    assert.doesNotMatch(harness.app.innerHTML, /現在の権限：管理責任者|member-add-form|権限を保存|利用を停止/);
  }
});

test("workspace作成結果不明は再作成させず一覧確認を案内する", async () => {
  let postCalls = 0;
  const { api, element, app } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return Response.json({
          code: "WORKSPACE_CREATE_RESULT_UNKNOWN",
          message: "作成処理の結果を確認できませんでした。重ねて作成せず、一覧を更新して確認してください。"
        }, { status: 502 });
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  await api.createWorkspace({ preventDefault() {}, currentTarget: form });

  assert.match(app.innerHTML, /重ねて作成せず/);
  assert.match(app.innerHTML, /一覧を更新/);
  assert.match(app.innerHTML, /一覧で結果を確認してください/);
  await api.createWorkspace({ preventDefault() {}, currentTarget: form });
  assert.equal(postCalls, 1);
});

test("workspace作成のAccess主体拒否403は旧sessionと保護shellを破棄する", async () => {
  let postCalls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      if (path !== "/api/workspaces") throw new Error(`unexpected fetch: ${path}`);
      postCalls += 1;
      return Response.json({ code: "ACCESS_ACTOR_FORBIDDEN", message: "この操作を行う権限がありません。" }, { status: 403 });
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "機密ワークスペース", slug: "secret", status: "active" }]
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const form = harness.element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  await harness.api.createWorkspace({ preventDefault() {}, currentTarget: form });

  assert.equal(postCalls, 1);
  assert.equal(harness.api.getCurrentSession(), null);
  assert.match(harness.app.innerHTML, /ワークスペースを表示できません|管理者に確認/);
  assert.doesNotMatch(harness.app.innerHTML, /機密ワークスペース|secret|workspace-form/);
});

test("workspace作成の通常business403はAccess主体失効と混同せず旧shellで再試行できる", async () => {
  const harness = createHarness({
    fetch: async (path) => {
      if (path !== "/api/workspaces") throw new Error(`unexpected fetch: ${path}`);
      return Response.json({ code: "ACCESS_FORBIDDEN", message: "この操作を行う権限がありません。" }, { status: 403 });
    }
  });
  const session = {
    user: { id: "user-1", email: "user@example.invalid" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales", status: "active" }]
  };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const form = harness.element("workspace-form");
  form.elements.name = { value: "新しい部門" };
  form.elements.slug = { value: "new-team" };

  await harness.api.createWorkspace({ preventDefault() {}, currentTarget: form });

  assert.equal(harness.api.getCurrentSession()?.user?.id, "user-1");
  assert.equal(harness.element("workspace-message").textContent, "この操作を行う権限がありません。");
  assert.match(harness.app.innerHTML, /id="workspace-form"/);
  assert.match(harness.app.innerHTML, /営業部/);
});

test("workspace作成中の再submitはRPCを重複送信しない", async () => {
  const response = deferred();
  let postCalls = 0;
  const { api, element } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return response.promise;
      }
      if (path === "/api/session") return Response.json({ user: { id: "user-1" }, workspaces: [] });
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  const first = api.createWorkspace({ preventDefault() {}, currentTarget: form });
  await api.createWorkspace({ preventDefault() {}, currentTarget: form });
  assert.equal(postCalls, 1);
  response.resolve(Response.json({ workspaceId: "11111111-1111-4111-8111-111111111111" }, { status: 201 }));
  await first;
});

test("一覧の権限不足は接続失敗と区別して案内する", async () => {
  const { api, app } = createHarness({
    fetch: async () => Response.json({
      code: "WORKSPACES_ACCESS_DENIED",
      message: "権限を確認できませんでした。"
    }, { status: 403 })
  });

  await api.loadSession();

  assert.match(app.innerHTML, /ワークスペースを表示できません/);
  assert.match(app.innerHTML, /管理者に確認/);
  assert.doesNotMatch(app.innerHTML, /サーバーに接続できません/);
});

test("結果不明ロックはページ再読込相当でもslugだけを復元する", () => {
  const { api, app, sessionStorageValues } = createHarness();
  sessionStorageValues.set("meccha-manual-uncertain-workspace", JSON.stringify({
    userId: "user-1",
    slug: "sales-team"
  }));
  const session = { user: { id: "user-1" }, workspaces: [] };

  api.restoreUncertainWorkspaceCreation("user-1");
  api.renderShell(session);

  assert.match(app.innerHTML, /sales-team/);
  assert.match(app.innerHTML, /一覧で結果を確認してください/);
  assert.equal(sessionStorageValues.get("meccha-manual-uncertain-workspace").includes("営業部"), false);
});

test("認証変更通知で旧workspace選択と結果不明ロックを即時破棄する", async () => {
  const { api, element, app, sessionStorageValues, emitBroadcast } = createHarness({
    enableBroadcast: true,
    fetch: async () => Response.json({ user: { id: "new-user" }, workspaces: [] })
  });
  const oldSession = { user: { id: "old-user" }, workspaces: [] };
  api.replaceCurrentSession(oldSession);
  api.renderShell(oldSession);
  const form = element("workspace-form");
  form.elements.name = { value: "旧ワークスペース" };
  form.elements.slug = { value: "old-workspace" };
  sessionStorageValues.set("meccha-manual-uncertain-workspace", JSON.stringify({ userId: "old-user", slug: "old-workspace" }));

  emitBroadcast({ type: "authentication-changed" });
  assert.match(app.innerHTML, /id="screen-content" class="boot" tabindex="-1"/);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(sessionStorageValues.has("meccha-manual-uncertain-workspace"), false);
  assert.doesNotMatch(app.innerHTML, /旧ワークスペース|old-workspace/);
});

test("非所属または停止中workspaceの選択操作は保存値を変更しない", () => {
  const { api, sessionStorageValues } = createHarness();
  const session = {
    user: { id: "user-1" },
    workspaces: [
      { id: "workspace-1", name: "営業部", status: "active" },
      { id: "workspace-2", name: "停止中", status: "suspended" }
    ]
  };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const before = sessionStorageValues.get("meccha-manual-current-workspace");

  api.selectCurrentWorkspace({ currentTarget: { value: "workspace-2" } });
  api.selectCurrentWorkspace({ currentTarget: { value: "other-tenant" } });

  assert.equal(sessionStorageValues.get("meccha-manual-current-workspace"), before);
});

test("同一ユーザーの認証変更通知では結果不明ロックと現在workspaceを維持する", async () => {
  const session = {
    user: { id: "user-1" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10" }]
  };
  const { api, sessionStorageValues, emitBroadcast } = createHarness({
    enableBroadcast: true,
    fetch: async () => Response.json(session)
  });
  sessionStorageValues.set("meccha-manual-uncertain-workspace", JSON.stringify({ userId: "user-1", slug: "pending-team" }));
  sessionStorageValues.set("meccha-manual-current-workspace", JSON.stringify({ userId: "user-1", workspaceId: "workspace-1" }));
  api.replaceCurrentSession(session);
  api.renderShell(session);

  emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => api.getCurrentSession()?.user?.id === "user-1", "同じユーザーのsessionを再取得する");

  assert.deepEqual(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")), {
    userId: "user-1",
    slug: "pending-team"
  });
  assert.deepEqual(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")), {
    userId: "user-1",
    workspaceId: "workspace-1"
  });
});

test("同一ユーザーの認証変更後にsession再取得が一時失敗しても固有状態を維持する", async () => {
  let sessionCalls = 0;
  const session = {
    user: { id: "user-1" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10" }]
  };
  const { api, app, sessionStorageValues, emitBroadcast } = createHarness({
    enableBroadcast: true,
    fetch: async () => {
      sessionCalls += 1;
      if (sessionCalls === 1) {
        return Response.json({ code: "WORKSPACES_FETCH_FAILED", message: "一時障害" }, { status: 502 });
      }
      return Response.json(session);
    }
  });
  sessionStorageValues.set("meccha-manual-uncertain-workspace", JSON.stringify({ userId: "user-1", slug: "pending-team" }));
  sessionStorageValues.set("meccha-manual-current-workspace", JSON.stringify({ userId: "user-1", workspaceId: "workspace-1" }));
  api.replaceCurrentSession(session);
  api.renderShell(session);

  emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => /サービスを読み込めません/.test(app.innerHTML), "一時障害を表示する");
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "pending-team");
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")).workspaceId, "workspace-1");

  await api.loadSession();
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "pending-team");
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")).workspaceId, "workspace-1");
});

test("保留中workspace POSTと同一ユーザー認証通知が競合しても結果不明を保存する", async () => {
  const createResponse = deferred();
  let sessionCalls = 0;
  let postCalls = 0;
  const session = { user: { id: "user-1" }, workspaces: [] };
  const { api, element, sessionStorageValues, emitBroadcast } = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return createResponse.promise;
      }
      if (path === "/api/session") {
        sessionCalls += 1;
        return Response.json(session);
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };
  const pending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => sessionCalls >= 1, "認証通知後のsessionを取得する");
  createResponse.resolve(Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "結果不明" }, { status: 502 }));
  await pending;
  await waitForCondition(() => sessionCalls >= 2, "結果不明保存後に現在sessionで再描画する");

  assert.equal(postCalls, 1);
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "sales-team");
});

test("workspace作成成功と同一ユーザー認証通知が競合しても最新一覧を再取得する", async () => {
  const createResponse = deferred();
  let sessionCalls = 0;
  let postCalls = 0;
  const initialSession = { user: { id: "user-1" }, workspaces: [] };
  const createdSession = {
    user: { id: "user-1" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10" }]
  };
  const { api, app, element, emitBroadcast } = createHarness({
    enableBroadcast: true,
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return createResponse.promise;
      }
      if (path === "/api/session") {
        sessionCalls += 1;
        return Response.json(sessionCalls === 1 ? initialSession : createdSession);
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  api.replaceCurrentSession(initialSession);
  api.renderShell(initialSession);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };
  const pending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => sessionCalls === 1, "認証通知後の旧一覧を取得する");
  await waitForCondition(() => /ワークスペースを作成中/.test(app.innerHTML), "再描画後も作成中を表示する");
  await api.createWorkspace({ preventDefault() {}, currentTarget: {} });
  assert.equal(postCalls, 1);
  createResponse.resolve(Response.json({ workspaceId: "11111111-1111-4111-8111-111111111111" }, { status: 201 }));
  await pending;
  await waitForCondition(() => sessionCalls === 2, "作成成功後に最新一覧を再取得する");
  await waitForCondition(() => /sales-team/.test(app.innerHTML), "作成済みworkspaceを表示する");
});

test("workspace作成POST直後に再読込しても永続ロックで再送を防ぐ", async () => {
  const createResponse = deferred();
  let postCalls = 0;
  const session = { user: { id: "user-1" }, workspaces: [] };
  const first = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return createResponse.promise;
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  first.api.replaceCurrentSession(session);
  first.api.renderShell(session);
  const form = first.element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };
  const pending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  const storedLock = first.sessionStorageValues.get("meccha-manual-uncertain-workspace");
  assert.equal(JSON.parse(storedLock).slug, "sales-team");

  const reloaded = createHarness({
    fetch: async () => {
      postCalls += 1;
      return Response.json({ workspaceId: "22222222-2222-4222-8222-222222222222" }, { status: 201 });
    }
  });
  reloaded.sessionStorageValues.set("meccha-manual-uncertain-workspace", storedLock);
  reloaded.api.replaceCurrentSession(session);
  reloaded.api.renderShell(session);
  assert.match(reloaded.app.innerHTML, /作成結果を確認中/);
  await reloaded.api.createWorkspace({ preventDefault() {}, currentTarget: {} });
  assert.equal(postCalls, 1);

  createResponse.resolve(Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "結果不明" }, { status: 502 }));
  await pending;
});

test("workspace作成POSTの曖昧な応答失敗は実listener経路で結果不明ロックにする", async () => {
  const cases = [
    ["fetch reject", async () => { throw new Error("connection reset after commit"); }],
    ["body abort", async () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error("body lost")); }
    }), { status: 201, headers: { "content-type": "application/json" } })],
    ["non-json 502", async () => new Response("bad gateway", {
      status: 502,
      headers: { "content-type": "text/html" }
    })],
    ["generic json 502", async () => Response.json({ message: "proxy failed" }, { status: 502 })],
    ["empty json 201", async () => Response.json({}, { status: 201 })],
    ["nested workspace 201", async () => Response.json({ workspace: { id: "11111111-1111-4111-8111-111111111111" } }, { status: 201 })],
    ["non-UUID workspaceId 201", async () => Response.json({ workspaceId: "workspace-1" }, { status: 201 })]
  ];

  for (const [label, workspaceResponse] of cases) {
    let postCalls = 0;
    const { api, element, app, sessionStorageValues } = createHarness({
      fetch: async (path) => {
        if (path === "/api/workspaces") {
          postCalls += 1;
          return workspaceResponse();
        }
        throw new Error(`unexpected fetch: ${path}`);
      }
    });
    const session = { user: { id: "user-1" }, workspaces: [] };
    api.replaceCurrentSession(session);
    api.renderShell(session);
    const form = element("workspace-form");
    form.elements.name = { value: "営業部" };
    form.elements.slug = { value: "sales-team" };

    await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
    await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

    assert.equal(postCalls, 1, label);
    assert.deepEqual(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")), {
      userId: "user-1",
      slug: "sales-team"
    }, label);
    assert.match(app.innerHTML, /重ねて作成せず/, label);
    assert.match(app.innerHTML, /一覧で結果を確認してください/, label);
  }
});

test("作成中の一覧更新と結果不明応答が競合してもロックを保存する", async () => {
  const createResponse = deferred();
  let postCalls = 0;
  const { api, element, app, sessionStorageValues } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return createResponse.promise;
      }
      if (path === "/api/session") return Response.json({ user: { id: "user-1" }, workspaces: [] });
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  const createPending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  await element("reload-button").listeners.get("click")({ currentTarget: element("reload-button") });
  createResponse.resolve(Response.json({
    code: "WORKSPACE_CREATE_RESULT_UNKNOWN",
    message: "結果不明"
  }, { status: 502 }));
  await createPending;
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.equal(postCalls, 1);
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "sales-team");
  assert.match(app.innerHTML, /一覧で結果を確認してください/);
});

test("保留中POSTを一覧で確認できたら遅延した結果不明応答で再ロックしない", async () => {
  const createResponse = deferred();
  const createdSession = {
    user: { id: "user-1" },
    workspaces: [{
      id: "11111111-1111-4111-8111-111111111111",
      name: "営業部",
      slug: "sales-team",
      status: "active",
      created_at: "2026-08-10T00:00:00Z"
    }]
  };
  const { api, element, app, sessionStorageValues } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") return createResponse.promise;
      if (path === "/api/session") return Response.json(createdSession);
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  const createPending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  await element("reload-button").listeners.get("click")({ currentTarget: element("reload-button") });

  assert.match(app.innerHTML, /作成済みのワークスペースを一覧で確認できました/);
  assert.doesNotMatch(app.innerHTML, /ワークスペースを作成中|作成結果を確認中/);
  assert.equal(sessionStorageValues.has("meccha-manual-uncertain-workspace"), false);

  createResponse.resolve(Response.json({
    code: "WORKSPACE_CREATE_RESULT_UNKNOWN",
    message: "遅延した結果不明"
  }, { status: 502 }));
  await createPending;

  assert.equal(sessionStorageValues.has("meccha-manual-uncertain-workspace"), false);
  assert.doesNotMatch(app.innerHTML, /重ねて作成せず|作成結果を確認中/);
  assert.match(app.innerHTML, /sales-team/);
});

test("確認済みPOST Aの遅延失敗は後続POST Bの結果確認ロックを消さない", async () => {
  const responseA = deferred();
  const responseB = deferred();
  let postCalls = 0;
  const createdSession = {
    user: { id: "user-1" },
    workspaces: [{
      id: "11111111-1111-4111-8111-111111111111",
      name: "営業部",
      slug: "sales-team",
      status: "active",
      created_at: "2026-08-10T00:00:00Z"
    }]
  };
  const { api, element, sessionStorageValues } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return postCalls === 1 ? responseA.promise : responseB.promise;
      }
      if (path === "/api/session") return Response.json(createdSession);
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const formA = element("workspace-form");
  formA.elements.name = { value: "営業部" };
  formA.elements.slug = { value: "sales-team" };

  const pendingA = formA.listeners.get("submit")({ preventDefault() {}, currentTarget: formA });
  await element("reload-button").listeners.get("click")({ currentTarget: element("reload-button") });

  const formB = element("workspace-form");
  formB.removeAttribute("aria-busy");
  formB.elements.name = { value: "サポート部" };
  formB.elements.slug = { value: "support-team" };
  const pendingB = formB.listeners.get("submit")({ preventDefault() {}, currentTarget: formB });
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "support-team");

  responseA.resolve(Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "Aの遅延失敗" }, { status: 502 }));
  await pendingA;

  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "support-team");

  responseB.resolve(Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "Bは結果不明" }, { status: 502 }));
  await pendingB;
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "support-team");
});

test("確認済みPOST Aの遅延成功と一覧再取得は後続POST Bのロックを消さない", async () => {
  const responseA = deferred();
  const responseB = deferred();
  let postCalls = 0;
  const createdSession = {
    user: { id: "user-1" },
    workspaces: [{
      id: "11111111-1111-4111-8111-111111111111",
      name: "営業部",
      slug: "sales-team",
      status: "active",
      created_at: "2026-08-10T00:00:00Z"
    }]
  };
  const { api, element, sessionStorageValues } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return postCalls === 1 ? responseA.promise : responseB.promise;
      }
      if (path === "/api/session") return Response.json(createdSession);
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const formA = element("workspace-form");
  formA.elements.name = { value: "営業部" };
  formA.elements.slug = { value: "sales-team" };

  const pendingA = formA.listeners.get("submit")({ preventDefault() {}, currentTarget: formA });
  await element("reload-button").listeners.get("click")({ currentTarget: element("reload-button") });

  const formB = element("workspace-form");
  formB.removeAttribute("aria-busy");
  formB.elements.name = { value: "サポート部" };
  formB.elements.slug = { value: "support-team" };
  const pendingB = formB.listeners.get("submit")({ preventDefault() {}, currentTarget: formB });

  responseA.resolve(Response.json({
    workspaceId: "11111111-1111-4111-8111-111111111111"
  }, { status: 201 }));
  await pendingA;

  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "support-team");

  responseB.resolve(Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "Bは結果不明" }, { status: 502 }));
  await pendingB;
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-uncertain-workspace")).slug, "support-team");
});

test("結果不明ロックはsessionStorageへ保存できなくてもページ内で再送を防ぐ", async () => {
  let postCalls = 0;
  const { api, element, app } = createHarness({
    sessionStorageSetThrows: true,
    fetch: async (path) => {
      if (path === "/api/workspaces") {
        postCalls += 1;
        return Response.json({ code: "WORKSPACE_CREATE_RESULT_UNKNOWN", message: "結果不明" }, { status: 502 });
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.equal(postCalls, 1);
  assert.match(app.innerHTML, /一覧で結果を確認してください/);
});

test("一覧更新と確定作成失敗が競合しても同じreloadボタンを再有効化する", async () => {
  const createResponse = deferred();
  const { api, app, element } = createHarness({
    fetch: async (path) => {
      if (path === "/api/session") return Response.json(session);
      if (path === "/api/workspaces") return createResponse.promise;
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1" }, workspaces: [] };
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };

  const createPending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  const reloadButton = element("reload-button");
  await reloadButton.listeners.get("click")({ currentTarget: reloadButton });
  assert.match(app.innerHTML, /ワークスペースを作成中/);
  createResponse.resolve(Response.json({ code: "WORKSPACE_CREATE_FORBIDDEN", message: "作成権限がありません。" }, { status: 403 }));
  await createPending;

  assert.equal(reloadButton.disabled, false);
  assert.equal(reloadButton.textContent, "一覧を更新");
  assert.equal(reloadButton["aria-busy"], undefined);
  assert.doesNotMatch(app.innerHTML, /ワークスペースを作成中/);
  assert.match(app.innerHTML, /作成権限がありません/);
  assert.equal(typeof element("workspace-form").listeners.get("submit"), "function");
});

test("一覧更新とworkspace作成401が競合しても再ログイン画面へ戻る", async () => {
  const createResponse = deferred();
  let sessionCalls = 0;
  const session = { user: { id: "user-1" }, workspaces: [] };
  const { api, app, element, sessionStorageValues } = createHarness({
    fetch: async (path) => {
      if (path === "/api/workspaces") return createResponse.promise;
      if (path === "/api/session") {
        sessionCalls += 1;
        if (sessionCalls === 1) return Response.json(session);
        return Response.json({ code: "SESSION_EXPIRED", message: "期限切れ" }, { status: 401 });
      }
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  api.replaceCurrentSession(session);
  api.renderShell(session);
  const form = element("workspace-form");
  form.elements.name = { value: "営業部" };
  form.elements.slug = { value: "sales-team" };
  const createPending = form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  const reloadButton = element("reload-button");
  await reloadButton.listeners.get("click")({ currentTarget: reloadButton });

  createResponse.resolve(Response.json({ code: "SESSION_EXPIRED", message: "期限切れ" }, { status: 401 }));
  await createPending;

  assert.match(app.innerHTML, /ログイン/);
  assert.doesNotMatch(app.innerHTML, /所属ワークスペース/);
  assert.equal(sessionStorageValues.has("meccha-manual-uncertain-workspace"), false);
});

test("workspace主要操作はrenderShellが登録したlistener経路で動作する", async () => {
  const calls = [];
  const session = {
    user: { id: "user-1" },
    workspaces: [
      { id: "workspace-1", name: "営業部", slug: "sales", status: "active", created_at: "2026-08-10" },
      { id: "workspace-2", name: "営業部", slug: "support", status: "active", created_at: "2026-08-10" }
    ]
  };
  const { api, element, app, focusedId, sessionStorageValues } = createHarness({
    fetch: async (path, options = {}) => {
      calls.push([path, options.method ?? "GET"]);
      if (path === "/api/workspaces") return Response.json({ workspaceId: "22222222-2222-4222-8222-222222222222" }, { status: 201 });
      if (path === "/api/session") return Response.json(session);
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  api.replaceCurrentSession(session);
  api.renderShell(session);

  const selector = element("current-workspace");
  selector.value = "workspace-2";
  selector.listeners.get("change")({ currentTarget: selector });
  assert.equal(JSON.parse(sessionStorageValues.get("meccha-manual-current-workspace")).workspaceId, "workspace-2");
  assert.match(app.innerHTML, /営業部（sales）/);
  assert.match(app.innerHTML, /営業部（support）/);

  const reloadButton = element("reload-button");
  await reloadButton.listeners.get("click")({ currentTarget: reloadButton });
  assert.equal(focusedId(), "reload-button");
  assert.match(app.innerHTML, /一覧を更新しました/);

  assert.equal(typeof element("workspace-form").listeners.get("submit"), "function");
  assert.deepEqual(calls, [["/api/session", "GET"]]);
});

test("workspace作成の権限・実行前拒否・サービス障害は結果不明ロックを解除する", async () => {
  for (const [label, status, code] of [
    ["forbidden", 403, "WORKSPACE_CREATE_FORBIDDEN"],
    ["rate limited", 502, "WORKSPACE_CREATE_FAILED"],
    ["service unavailable", 502, "WORKSPACE_CREATE_SERVICE_UNAVAILABLE"]
  ]) {
    let postCalls = 0;
    const { api, element, sessionStorageValues } = createHarness({
      fetch: async (path) => {
        if (path !== "/api/workspaces") throw new Error(`unexpected fetch: ${path}`);
        postCalls += 1;
        return Response.json({ code, message: `${label} message` }, { status });
      }
    });
    const session = { user: { id: "user-1" }, workspaces: [] };
    api.replaceCurrentSession(session);
    api.renderShell(session);
    const form = element("workspace-form");
    form.elements.name = { value: "営業部" };
    form.elements.slug = { value: "sales-team" };

    await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
    await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

    assert.equal(postCalls, 2, label);
    assert.equal(sessionStorageValues.has("meccha-manual-uncertain-workspace"), false, label);
    assert.equal(element("workspace-message").textContent, `${label} message`, label);
  }
});

test("一覧上限超過の手動更新は既存一覧を保持して管理者整理を案内する", async () => {
  const session = {
    user: { id: "user-1" },
    workspaces: [{ id: "workspace-1", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10" }]
  };
  const { api, app, element } = createHarness({
    fetch: async () => Response.json({
      code: "WORKSPACES_LIMIT_EXCEEDED",
      message: "所属ワークスペースが多いため一覧を表示できません。管理者に整理を依頼してください。"
    }, { status: 409 })
  });
  api.replaceCurrentSession(session);
  api.renderShell(session);

  await element("reload-button").listeners.get("click")({ currentTarget: element("reload-button") });

  assert.match(app.innerHTML, /営業部/);
  assert.match(app.innerHTML, /管理者に整理を依頼/);
  assert.doesNotMatch(app.innerHTML, /通信環境を確認/);
});

test("共通シェルのメールと選択中workspace名はHTMLとして解釈可能な形で出力しない", () => {
  const unsafeEmail = 'user"><img src=x onerror=alert(1)>@example.invalid';
  const unsafeName = '<svg onload=alert(1)>営業部';
  const session = {
    user: { id: "user-1", email: unsafeEmail },
    workspaces: [{
      id: "11111111-1111-4111-8111-111111111111",
      name: unsafeName,
      slug: "sales-team",
      status: "active",
      created_at: "2026-08-10T00:00:00Z"
    }]
  };
  const { api, app } = createHarness();

  api.replaceCurrentSession(session);
  api.renderShell(session);

  assert.doesNotMatch(app.innerHTML, /<img src=x onerror=/);
  assert.doesNotMatch(app.innerHTML, /<svg onload=/);
  assert.match(app.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(app.innerHTML, /&lt;svg onload=alert\(1\)&gt;営業部/);
});

test("メンバー一覧を明示操作で読み込みowner/adminだけに変更UIを表示する", async () => {
  const workspace = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "営業部",
    slug: "sales-team",
    status: "active",
    created_at: "2026-08-10T00:00:00Z"
  };
  const members = [
    {
      userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      displayName: "管理責任者",
      role: "owner",
      status: "active",
      joinedAt: "2026-08-10T00:00:00Z"
    },
    {
      userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      displayName: "編集担当",
      role: "editor",
      status: "active",
      joinedAt: "2026-08-10T01:00:00Z"
    }
  ];
  const session = {
    user: { id: members[0].userId, email: "owner@example.invalid" },
    workspaces: [workspace]
  };
  const harness = createHarness({
    fetch: async (path) => {
      assert.equal(path, `/api/workspaces/${workspace.id}/members`);
      return Response.json({ workspaceId: workspace.id, currentUserRole: "owner", members });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  assert.match(harness.app.innerHTML, /id="workspace-nav-button" class="nav-item nav-button active" type="button" aria-current="page">ワークスペース/);
  assert.match(harness.app.innerHTML, /id="members-nav-button" class="nav-item nav-button" type="button">メンバー管理/);
  assert.match(harness.app.innerHTML, /id="manual-nav-button" class="nav-item nav-button" type="button">手順書/);
  assert.match(harness.app.innerHTML, /<button type="button" class="nav-item nav-button recording-help" aria-haspopup="dialog" aria-controls="recording-guide"/);
  assert.doesNotMatch(harness.app.innerHTML, /操作を記録<\/span><span class="nav-status">準備中/);
  assert.match(harness.app.innerHTML, /現在の権限：メンバー一覧で確認/);
  assert.match(harness.app.innerHTML, /メンバー一覧を表示/);
  assert.doesNotMatch(harness.app.innerHTML, /member-add-form/);

  harness.element("members-reload-button").listeners.get("click")();
  assert.equal(harness.focusedId(), "members-loading-status");
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "メンバー一覧が読み込まれませんでした");

  assert.match(harness.app.innerHTML, /参加コードでメンバーを追加/);
  assert.match(harness.app.innerHTML, /現在の権限：管理責任者/);
  assert.match(harness.app.innerHTML, /member-save-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/);
  assert.match(harness.app.innerHTML, /編集担当さんの<\/span>権限を保存/);
  assert.match(harness.app.innerHTML, /編集担当さんの<\/span>利用を停止/);
  assert.doesNotMatch(harness.app.innerHTML, /member-stop-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/);
  assert.doesNotMatch(harness.app.innerHTML, /member-handoff-note|nav-scope/u);
});

test("editor/viewerのメンバー画面は一覧だけを表示し変更操作を出さない", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const session = {
    user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "editor@example.invalid" },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  const harness = createHarness({
    fetch: async () => Response.json({
      workspaceId,
      currentUserRole: "editor",
      members: [{
        userId: session.user.id,
        displayName: "編集担当",
        role: "editor",
        status: "active",
        joinedAt: "2026-08-10T00:00:00Z"
      }]
    })
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "editor一覧が読み込まれませんでした");

  assert.match(harness.app.innerHTML, /現在の権限は「編集者」/);
  assert.doesNotMatch(harness.app.innerHTML, /member-add-form|権限を保存|利用を停止/);
});

test("確認済みの本人権限はメンバー再読込中と一時障害後も共通シェルに保持する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const session = {
    user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  let calls = 0;
  const harness = createHarness({
    fetch: async () => {
      calls += 1;
      if (calls === 1) {
        return Response.json({
          workspaceId,
          currentUserRole: "editor",
          members: [{
            userId: session.user.id,
            displayName: "編集担当",
            role: "editor",
            status: "active",
            joinedAt: "2026-08-10T00:00:00Z"
          }]
        });
      }
      return Response.json({ code: "WORKSPACE_MEMBERS_FETCH_FAILED", message: "一時的に権限を確認できませんでした。" }, { status: 502 });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  harness.element("members-reload-button").listeners.get("click")();
  assert.match(harness.app.innerHTML, /現在の権限：編集者/);
  assert.equal(harness.focusedId(), "members-loading-status");
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "error", "再読込失敗になりませんでした");

  assert.match(harness.app.innerHTML, /前回確認した権限：編集者/);
  assert.match(harness.app.innerHTML, /一時的に権限を確認できませんでした/);
});

test("メンバー再読込が403なら失効した本人権限と操作UIを破棄する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const session = {
    user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  let calls = 0;
  const harness = createHarness({
    fetch: async () => {
      calls += 1;
      if (calls === 1) {
        return Response.json({
          workspaceId,
          currentUserRole: "owner",
          members: [{ userId: session.user.id, displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" }]
        });
      }
      return Response.json({ code: "WORKSPACE_MEMBERS_ACCESS_DENIED", message: "権限を確認できませんでした。" }, { status: 403 });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "error", "権限拒否になりませんでした");

  assert.match(harness.app.innerHTML, /現在の権限：確認できません/);
  assert.doesNotMatch(harness.app.innerHTML, /現在の権限：管理責任者|member-add-form|権限を保存|利用を停止/);
});

test("参加コード追加はコードを画面から消して最新一覧を再取得する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    displayName: "管理責任者",
    role: "owner",
    status: "active",
    joinedAt: "2026-08-10T00:00:00Z"
  };
  const added = {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    displayName: "追加担当",
    role: "viewer",
    status: "active",
    joinedAt: "2026-08-10T01:00:00Z"
  };
  const calls = [];
  let listCount = 0;
  const session = {
    user: { id: owner.userId, email: "owner@example.invalid" },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  const harness = createHarness({
    fetch: async (path, options = {}) => {
      calls.push({ path, method: options.method || "GET", body: options.body });
      if (path.endsWith("/members") && options.method === "POST") {
        return Response.json({ member: added }, { status: 201 });
      }
      listCount += 1;
      return Response.json({ workspaceId, currentUserRole: "owner", members: listCount === 1 ? [owner] : [owner, added] });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  const form = harness.element("member-add-form");
  const joinCode = `mmj_${"A".repeat(43)}`;
  assert.match(harness.app.innerHTML, /<option value="" disabled selected>権限を選択/u);
  const submit = () => form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  // A valid code alone must not silently choose editor or an unsupported role.
  for (const role of ["", "owner"]) {
    let hint = "";
    form.elements.memberJoinCode = { value: joinCode };
    form.elements.memberRole = { value: role, setCustomValidity(message) { hint = message; } };
    await submit();
    assert.match(hint, /権限を選んでください/u);
    assert.equal(calls.some(call => call.method === "POST"), false);
  }
  form.elements.memberJoinCode = { value: "invalid" };
  form.elements.memberRole = { value: "viewer" };
  await submit();
  assert.equal(harness.api.getWorkspaceMembersState().addDraftRole, "viewer");
  assert.match(harness.app.innerHTML, /<option value="viewer" selected>閲覧者/u);
  assert.match(harness.app.innerHTML, /閲覧者として追加/u);
  assert.doesNotMatch(harness.app.innerHTML, /<option value="editor" selected>編集者/u);
  assert.equal(calls.some(call => call.method === "POST"), false);
  form.elements.memberJoinCode = { value: `  ${joinCode}  ` };
  form.elements.memberRole = { value: "viewer" };
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  await waitForCondition(
    () => harness.api.getWorkspaceMembersState()?.members.length === 2,
    "追加後の一覧が読み込まれませんでした"
  );

  const post = calls.find((call) => call.method === "POST");
  assert.deepEqual(JSON.parse(post.body), { joinCode, role: "viewer" });
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(joinCode));
  assert.equal(harness.api.getWorkspaceMembersState().message, "メンバーを追加しました。");
  assert.match(harness.app.innerHTML, /<option value="" disabled selected>権限を選択/u);
  assert.equal(harness.api.getWorkspaceMembersState().addDraftRole, "");
  assert.equal(harness.focusedId(), "members-message");
});

test("メンバー追加の入力は同じ管理者と保存先だけで保持し、遅い応答や権限の回復で復元しない", async () => {
  const first = "11111111-1111-4111-8111-111111111111", second = "22222222-2222-4222-8222-222222222222";
  const firstOwner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", nextOwner = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const workspaces = [first, second].map((id, i) => ({ id, name: "研修店", slug: "team-" + i, status: "active", created_at: "2026-08-09T00:00:00Z" }));
  const started = deferred();
  let role = "owner", account = firstOwner, pending;
  const result = id => Response.json({ workspaceId: id, currentUserRole: role, members: [
    { userId: account, displayName: "担当者", role, status: "active", joinedAt: null }
  ] });
  const { api, app, element } = createHarness({
    fetch: async (path, options = {}) => {
      assert.equal(options.method || "GET", "GET");
      if (pending) { started.resolve(); return pending.promise; }
      return result(path.split("/")[3]);
    }
  });
  const login = (id, status = "ready") => {
    account = id;
    const session = { user: { id }, authMode: "product", workspaces, manuals: { status: "ready" }, members: { status } };
    api.replaceCurrentSession(session); api.renderShell(session);
  };
  const typeDraft = () => {
    element("member-role").listeners.get("change")({ currentTarget: { value: "viewer" } });
    element("member-join-code").listeners.get("input")({ currentTarget: { value: "draft-code" } });
    assert.equal(element("member-add-submit").textContent, "閲覧者として追加");
  };
  const cleared = () => {
    assert.ok(!api.getWorkspaceMembersState()?.addDraftJoinCode);
    assert.ok(!api.getWorkspaceMembersState()?.addDraftRole);
    assert.doesNotMatch(app.innerHTML, /draft-code|閲覧者として追加/u);
  };
  login(firstOwner);
  await api.loadWorkspaceMembers(first);
  typeDraft();
  await api.loadWorkspaceMembers(first);
  assert.match(app.innerHTML, /value="draft-code"/u);
  assert.match(app.innerHTML, /閲覧者として追加/u);
  role = "viewer";
  await api.loadWorkspaceMembers(first); cleared();
  role = "owner";
  await api.loadWorkspaceMembers(first); cleared();
  typeDraft();
  pending = deferred();
  const slow = api.loadWorkspaceMembers(first);
  await started.promise;
  api.selectCurrentWorkspace({ currentTarget: { value: second } });
  pending.resolve(result(first)); pending = null;
  await slow;
  await api.loadWorkspaceMembers(second); cleared();
  assert.equal(api.getWorkspaceMembersState().workspaceId, second);
  typeDraft();
  login(nextOwner);
  api.selectCurrentWorkspace({ currentTarget: { value: second } });
  await api.loadWorkspaceMembers(second); cleared();
  typeDraft();
  login(nextOwner, "migration"); cleared();
  login(nextOwner);
  await api.loadWorkspaceMembers(second); cleared();
});

test("参加コード消費後に応答を読めなくても再送せず最新一覧で結果を確認する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    displayName: "管理責任者",
    role: "owner",
    status: "active",
    joinedAt: "2026-08-10T00:00:00Z"
  };
  const added = {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    displayName: "追加担当",
    role: "viewer",
    status: "active",
    joinedAt: "2026-08-10T01:00:00Z"
  };
  const joinCode = `mmj_${"T".repeat(43)}`;
  let committed = false;
  let postCount = 0;
  const session = {
    user: { id: owner.userId },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }]
  };
  const harness = createHarness({
    fetch: async (path, options = {}) => {
      if (path.endsWith("/members") && options.method === "POST") {
        postCount += 1;
        committed = true;
        return new Response("応答本文が壊れました", {
          status: 201,
          headers: { "content-type": "text/plain" }
        });
      }
      return Response.json({
        workspaceId,
        currentUserRole: "owner",
        members: committed ? [owner, added] : [owner]
      });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  const form = harness.element("member-add-form");
  form.elements.memberJoinCode = { value: joinCode };
  form.elements.memberRole = { value: "viewer" };
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });

  assert.equal(postCount, 1);
  assert.equal(harness.api.getWorkspaceMembersState().members.length, 2);
  assert.match(harness.api.getWorkspaceMembersState().message, /変更結果を一覧で確認/);
  assert.equal(harness.api.getWorkspaceMembersState().messageKind, "warning");
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(joinCode));
});

test("ワークスペース切替後は旧メンバー一覧の遅延応答を採用しない", async () => {
  const delayedMembers = deferred();
  const workspaces = [
    { id: "11111111-1111-4111-8111-111111111111", name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" },
    { id: "22222222-2222-4222-8222-222222222222", name: "企画部", slug: "planning-team", status: "active", created_at: "2026-08-10T01:00:00Z" }
  ];
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces };
  const harness = createHarness({ fetch: async () => delayedMembers.promise });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  harness.element("members-reload-button").listeners.get("click")();

  harness.api.selectCurrentWorkspace({ currentTarget: { value: workspaces[1].id } });
  delayedMembers.resolve(Response.json({
    workspaceId: workspaces[0].id,
    currentUserRole: "owner",
    members: [{
      userId: session.user.id,
      displayName: "旧メンバー",
      role: "owner",
      status: "active",
      joinedAt: "2026-08-10T00:00:00Z"
    }]
  }));
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(harness.api.getWorkspaceMembersState().workspaceId, workspaces[1].id);
  assert.equal(harness.api.getWorkspaceMembersState().status, "idle");
  assert.doesNotMatch(harness.app.innerHTML, /旧メンバー/);
});

test("権限変更と利用停止はdesired stateを送り毎回最新一覧で確定する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    displayName: "管理責任者",
    role: "owner",
    status: "active",
    joinedAt: "2026-08-10T00:00:00Z"
  };
  const editor = {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    displayName: "編集担当",
    role: "editor",
    status: "active",
    joinedAt: "2026-08-10T01:00:00Z"
  };
  let members = [owner, editor];
  const patches = [];
  const session = {
    user: { id: owner.userId },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  const harness = createHarness({
    fetch: async (path, options = {}) => {
      if (options.method === "PATCH") {
        const body = JSON.parse(options.body);
        patches.push(body);
        members = body.status === "removed"
          ? [owner]
          : [owner, { ...editor, role: body.role }];
        return Response.json({ member: { ...editor, role: body.role, status: body.status } });
      }
      return Response.json({ workspaceId, currentUserRole: "owner", members });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  harness.element(`member-role-${editor.userId}`).value = "viewer";
  await harness.api.updateWorkspaceMemberFromUi(editor.userId, false);
  assert.deepEqual(patches[0], { role: "viewer", status: "active" });
  assert.equal(harness.api.getWorkspaceMembersState().members[1].role, "viewer");

  await harness.api.updateWorkspaceMemberFromUi(editor.userId, true);
  assert.deepEqual(patches[1], { role: "viewer", status: "removed" });
  assert.equal(harness.api.getWorkspaceMembersState().members.length, 1);
  assert.equal(harness.api.getWorkspaceMembersState().message, "メンバーの利用を停止しました。");
});

test("メンバー変更が403なら失効した管理権限と操作UIを破棄する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  const session = {
    user: { id: owner.userId },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  const harness = createHarness({
    fetch: async (_path, options = {}) => options.method === "PATCH"
      ? Response.json({ code: "WORKSPACE_MEMBER_CHANGE_FORBIDDEN", message: "管理権限を確認できませんでした。" }, { status: 403 })
      : Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] })
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  harness.element(`member-role-${editor.userId}`).value = "viewer";
  await harness.api.updateWorkspaceMemberFromUi(editor.userId, false);

  assert.equal(harness.api.getWorkspaceMembersState().status, "error");
  assert.match(harness.app.innerHTML, /現在の権限：確認できません|管理権限を確認できませんでした/);
  assert.doesNotMatch(harness.app.innerHTML, /現在の権限：管理責任者|member-add-form|権限を保存|利用を停止/);
});

test("メンバー保存中の同一ユーザー認証変更後は応答確定を待って最新一覧を再照合する", async () => {
  const patchResponse = deferred();
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    displayName: "管理責任者",
    role: "owner",
    status: "active",
    joinedAt: "2026-08-10T00:00:00Z"
  };
  const editor = {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    displayName: "編集担当",
    role: "editor",
    status: "active",
    joinedAt: "2026-08-10T01:00:00Z"
  };
  const session = {
    user: { id: owner.userId },
    workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active", created_at: "2026-08-10T00:00:00Z" }]
  };
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path, options = {}) => {
      if (path === "/api/session") return Response.json(session);
      if (options.method === "PATCH") return patchResponse.promise;
      return Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "初回一覧が読み込まれませんでした");

  harness.element(`member-role-${editor.userId}`).value = "viewer";
  const saving = harness.api.updateWorkspaceMemberFromUi(editor.userId, false);
  assert.equal(harness.focusedId(), "members-message");
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "saving", "保存中になりませんでした");
  harness.emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "saving", "認証変更後の結果確認待ちが維持されませんでした");

  patchResponse.resolve(Response.json({ member: { ...editor, role: "viewer" } }));
  await saving;
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "認証変更後に一覧を再照合できませんでした");
  assert.match(harness.api.getWorkspaceMembersState().message, /変更結果を最新の一覧で確認/);
  assert.equal(harness.focusedId(), "members-message");
});

test("利用停止中の同一ユーザー認証変更も停止応答後に一覧を再照合する", async () => {
  const mutationResponse = deferred();
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  const session = { user: { id: owner.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  let stopped = false;
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path, options = {}) => {
      if (path === "/api/session") return Response.json(session);
      if (options.method === "PATCH") {
        const response = await mutationResponse.promise;
        stopped = true;
        return response;
      }
      return Response.json({ workspaceId, currentUserRole: "owner", members: stopped ? [owner] : [owner, editor] });
    }
  });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
  const saving = harness.api.updateWorkspaceMemberFromUi(editor.userId, true);
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "saving", "停止処理が開始されませんでした");
  harness.emitBroadcast({ type: "authentication-changed" });
  mutationResponse.resolve(Response.json({ member: { ...editor, status: "removed" } }));
  await saving;
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "停止後一覧を再照合できませんでした");
  assert.equal(harness.api.getWorkspaceMembersState().members.length, 1);
  assert.match(harness.api.getWorkspaceMembersState().message, /変更結果を最新の一覧で確認/);
});

test("保存中に認証主体が変わった場合は旧ユーザーの保留状態を破棄する", async () => {
  const mutationResponse = deferred();
  const oldWorkspaceId = "11111111-1111-4111-8111-111111111111";
  const newWorkspaceId = "22222222-2222-4222-8222-222222222222";
  const oldUser = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "旧管理者", role: "admin", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const target = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  const oldSession = { user: { id: oldUser.userId }, workspaces: [{ id: oldWorkspaceId, name: "旧営業部", slug: "old-sales", status: "active" }] };
  const newSession = { user: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }, workspaces: [{ id: newWorkspaceId, name: "新企画部", slug: "new-plan", status: "active" }] };
  const harness = createHarness({
    enableBroadcast: true,
    fetch: async (path, options = {}) => {
      if (path === "/api/session") return Response.json(newSession);
      if (options.method === "PATCH") return mutationResponse.promise;
      return Response.json({ workspaceId: oldWorkspaceId, currentUserRole: "admin", members: [oldUser, target] });
    }
  });
  harness.api.replaceCurrentSession(oldSession);
  harness.api.renderShell(oldSession);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "旧一覧が読み込まれませんでした");
  const saving = harness.api.updateWorkspaceMemberFromUi(target.userId, false);
  harness.emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => harness.api.getCurrentSession()?.user?.id === newSession.user.id, "認証主体が切り替わりませんでした");
  mutationResponse.resolve(Response.json({ member: { ...target, role: "editor" } }));
  await saving;
  assert.equal(harness.api.getWorkspaceMembersState().workspaceId, newWorkspaceId);
  assert.equal(harness.api.getWorkspaceMembersState().status, "idle");
  assert.doesNotMatch(harness.app.innerHTML, /旧営業部|旧管理者/);
});

test("利用停止は確認をキャンセルでき確認後だけ送信する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  const session = { user: { id: owner.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  for (const [confirmResult, expectedPatchCount] of [[false, 0], [true, 1]]) {
    let patchCount = 0;
    const harness = createHarness({
      confirmResult,
      fetch: async (_path, options = {}) => {
        if (options.method === "PATCH") {
          patchCount += 1;
          return Response.json({ member: { ...editor, status: "removed" } });
        }
        return Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] });
      }
    });
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    await harness.element("members-reload-button").listeners.get("click")();
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
    await harness.api.updateWorkspaceMemberFromUi(editor.userId, true);
    assert.equal(patchCount, expectedPatchCount);
    assert.match(harness.confirmationMessages[0], /一覧から表示されなくなります/);
  }
});

test("自分自身の利用停止はUIと関数の両方で拒否する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const admin = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "自分", role: "admin", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  let patchCount = 0;
  const session = { user: { id: admin.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  const harness = createHarness({ fetch: async (_path, options = {}) => {
    if (options.method === "PATCH") patchCount += 1;
    return Response.json({ workspaceId, currentUserRole: "admin", members: [owner, admin] });
  } });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(`member-stop-${admin.userId}`));
  assert.match(harness.app.innerHTML, /自分自身の利用停止はできません/);
  await harness.api.updateWorkspaceMemberFromUi(admin.userId, true);
  assert.equal(patchCount, 0);
  assert.match(harness.api.getWorkspaceMembersState().message, /自分自身の利用は停止できません/);
});

test("管理者への昇格は影響確認をキャンセルでき確認後だけ送信する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const editor = { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "編集担当", role: "editor", status: "active", joinedAt: "2026-08-10T01:00:00Z" };
  for (const [confirmResult, expectedPatchCount] of [[false, 0], [true, 1]]) {
    let patchCount = 0;
    const session = { user: { id: owner.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
    const harness = createHarness({ confirmResult, fetch: async (_path, options = {}) => {
      if (options.method === "PATCH") {
        patchCount += 1;
        return Response.json({ member: { ...editor, role: "admin" } });
      }
      return Response.json({ workspaceId, currentUserRole: "owner", members: [owner, editor] });
    } });
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    await harness.element("members-reload-button").listeners.get("click")();
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
    harness.element(`member-role-${editor.userId}`).value = "admin";
    await harness.api.updateWorkspaceMemberFromUi(editor.userId, false);
    assert.equal(patchCount, expectedPatchCount);
    assert.match(harness.confirmationMessages[0], /メンバーの追加・権限変更・利用停止/);
  }
});

test("不正な参加コードは入力値とエラー関連付けを保ち入力欄へ戻す", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const session = { user: { id: owner.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  const harness = createHarness({ fetch: async () => Response.json({ workspaceId, currentUserRole: "owner", members: [owner] }) });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
  const form = harness.element("member-add-form");
  form.elements.memberJoinCode = { value: "bad<code" };
  form.elements.memberRole = { value: "editor" };
  await form.listeners.get("submit")({ preventDefault() {}, currentTarget: form });
  assert.match(harness.app.innerHTML, /value="bad&lt;code"/);
  assert.match(harness.app.innerHTML, /<option value="editor" selected>編集者/u);
  assert.match(harness.app.innerHTML, /aria-invalid="true" aria-describedby="member-join-code-error"/);
  assert.match(harness.app.innerHTML, /参加コードの形式を確認してください/);
  assert.equal(harness.focusedId(), "member-join-code");
});

test("参加コード入力欄はtrim後47文字を許可し48文字目だけを制限する", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const owner = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", displayName: "管理責任者", role: "owner", status: "active", joinedAt: "2026-08-10T00:00:00Z" };
  const session = { user: { id: owner.userId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  const harness = createHarness({ fetch: async () => Response.json({ workspaceId, currentUserRole: "owner", members: [owner] }) });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "一覧が読み込まれませんでした");
  const field = harness.element("member-join-code");
  field.focus();
  const validWithWhitespace = "  " + "m".repeat(47) + "  ";
  field.value = validWithWhitespace;
  field.listeners.get("input")({ currentTarget: field });
  assert.equal(field.value, validWithWhitespace);

  field.value = "  " + "m".repeat(48) + "  ";
  field.listeners.get("input")({ currentTarget: field });
  assert.equal(field.value, validWithWhitespace);
  assert.equal(field["aria-invalid"], "true");
  assert.equal(field["aria-describedby"], "member-join-code-error");
  assert.equal(harness.element("member-join-code-error").hidden, false);
  assert.match(harness.element("member-join-code-error").textContent, /47文字以内/);
  assert.equal(harness.element("member-join-code-error").role, "alert");
  assert.equal(harness.element("member-join-code-error")["aria-live"], "assertive");
  assert.equal(harness.element("member-join-code-error")["aria-atomic"], "true");
  assert.equal(harness.focusedId(), "member-join-code");
});

test("参加コードは明示発行時だけ表示しStorageへ保存しない", async () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const joinCode = `mmj_${"Z".repeat(43)}`;
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales-team", status: "active" }] };
  const harness = createHarness({ fetch: async (path, options = {}) => {
    assert.equal(path, "/api/member-join-code");
    assert.equal(options.method, "POST");
    return Response.json({ joinCode, expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString() }, { status: 201 });
  } });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(joinCode));
  await harness.element("issue-join-code-button").listeners.get("click")();
  await waitForCondition(() => harness.app.innerHTML.includes(joinCode), "参加コードが表示されませんでした");
  assert.doesNotMatch(JSON.stringify([...harness.storage.entries()]), /mmj_/);
  assert.doesNotMatch(JSON.stringify([...harness.sessionStorageValues.entries()]), /mmj_/);
  assert.match(harness.app.innerHTML, /参加コードは秘密情報です/);
  assert.match(harness.app.innerHTML, /グループチャットや共有チャンネルには送らない/);
});

test("参加コード発行中の同一ユーザー認証変更は遅延成功後に発行状態を確定する", async () => {
  const response = deferred();
  const joinCode = `mmj_${"S".repeat(43)}`;
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [] };
  const harness = createHarness({ enableBroadcast: true, fetch: async (path) => {
    if (path === "/api/session") return Response.json(session);
    return response.promise;
  } });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const issuing = harness.element("issue-join-code-button").listeners.get("click")();
  assert.equal(harness.focusedId(), "join-code-message");
  harness.emitBroadcast({ type: "authentication-changed" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(harness.app.innerHTML, /発行中/);
  response.resolve(Response.json({ joinCode, expiresAt: new Date(Date.now() + 600000).toISOString() }, { status: 201 }));
  await issuing;
  await waitForCondition(() => harness.app.innerHTML.includes(joinCode), "認証変更後に発行成功を確定できませんでした");
  assert.doesNotMatch(harness.app.innerHTML, /発行中/);
});

test("参加コード発行中の同一ユーザー認証変更は遅延失敗後に再発行可能になる", async () => {
  const response = deferred();
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [] };
  const harness = createHarness({ enableBroadcast: true, fetch: async (path) => {
    if (path === "/api/session") return Response.json(session);
    return response.promise;
  } });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  const issuing = harness.element("issue-join-code-button").listeners.get("click")();
  harness.emitBroadcast({ type: "authentication-changed" });
  await new Promise((resolve) => setImmediate(resolve));
  response.resolve(Response.json({ code: "JOIN_CODE_CREATE_RESULT_UNKNOWN", message: "参加コードを確認できませんでした。再発行してください。" }, { status: 502 }));
  await issuing;
  await waitForCondition(() => /再発行してください/.test(harness.app.innerHTML), "認証変更後の発行失敗を表示できませんでした");
  assert.doesNotMatch(harness.app.innerHTML, /発行中/);
  assert.match(harness.app.innerHTML, /参加コードを発行/);
});

test("参加コード発行中に別ユーザーへ変わったら遅延した平文を表示しない", async () => {
  const response = deferred();
  const secretCode = `mmj_${"X".repeat(43)}`;
  const oldSession = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [] };
  const newSession = { user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }, workspaces: [] };
  const harness = createHarness({ enableBroadcast: true, fetch: async (path) => {
    if (path === "/api/session") return Response.json(newSession);
    return response.promise;
  } });
  harness.api.replaceCurrentSession(oldSession);
  harness.api.renderShell(oldSession);
  const issuing = harness.element("issue-join-code-button").listeners.get("click")();
  harness.emitBroadcast({ type: "authentication-changed" });
  await waitForCondition(() => harness.api.getCurrentSession()?.user?.id === newSession.user.id, "別ユーザーへ切り替わりませんでした");
  response.resolve(Response.json({ joinCode: secretCode, expiresAt: new Date(Date.now() + 600000).toISOString() }, { status: 201 }));
  await issuing;
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(secretCode));
  assert.doesNotMatch(harness.app.innerHTML, /発行中/);
});

test("参加コードは期限到達時に画面とstateから消えて再発行を案内する", async () => {
  const nowMs = Date.UTC(2026, 7, 11, 0, 0, 0);
  const joinCode = `mmj_${"E".repeat(43)}`;
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [] };
  const harness = createHarness({ nowMs, fetch: async () => Response.json({
    joinCode,
    expiresAt: new Date(nowMs + 600000).toISOString()
  }, { status: 201 }) });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  await harness.element("issue-join-code-button").listeners.get("click")();
  assert.match(harness.app.innerHTML, new RegExp(joinCode));
  harness.advanceTime(600000);
  assert.doesNotMatch(harness.app.innerHTML, new RegExp(joinCode));
  assert.doesNotMatch(harness.app.innerHTML, /copy-join-code-button/);
  assert.match(harness.app.innerHTML, /有効期限が切れました。新しいコードを発行してください/);
});

test("参加コードの再発行は現在コード失効の確認をキャンセルでき確認後だけ送信する", async () => {
  const firstCode = `mmj_${"F".repeat(43)}`;
  const secondCode = `mmj_${"N".repeat(43)}`;
  const session = { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, workspaces: [] };
  for (const [confirmResult, expectedCalls] of [[false, 1], [true, 2]]) {
    let calls = 0;
    const harness = createHarness({ confirmResult, fetch: async () => {
      calls += 1;
      return Response.json({ joinCode: calls === 1 ? firstCode : secondCode, expiresAt: new Date(Date.now() + 600000).toISOString() }, { status: 201 });
    } });
    harness.api.replaceCurrentSession(session);
    harness.api.renderShell(session);
    await harness.element("issue-join-code-button").listeners.get("click")();
    await harness.element("issue-join-code-button").listeners.get("click")();
    assert.equal(calls, expectedCalls);
    assert.match(harness.confirmationMessages[0], /現在のコードはすぐに無効/);
    assert.match(harness.app.innerHTML, new RegExp(confirmResult ? secondCode : firstCode));
  }
});

test("product logout完了時は待機中に表示されたログイン入力を再描画で失わない", async () => {
  const logoutResponse = deferred();
  let providerCalls = 0;
  const harness = createHarness({
    fetch: async (path) => {
      if (path === "/api/auth/providers") {
        providerCalls += 1;
        return Response.json({ providers: { google: true, chatgpt: false }, password: true });
      }
      if (path === "/api/auth/logout") return logoutResponse.promise;
      throw new Error(`unexpected fetch: ${path}`);
    }
  });
  const session = { user: { id: "user-1", email: "user@example.invalid" }, workspaces: [] };
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);

  const logoutRequest = harness.api.logout();
  harness.advanceTime(0);
  await waitForCondition(() => harness.element("login-form")?.hidden === false, "ログイン入力を表示できませんでした");
  harness.element("email").value = "draft@example.test";
  harness.element("password").value = "draft-password";
  logoutResponse.resolve(Response.json({ status: "ok" }));
  await logoutRequest;

  assert.equal(harness.element("email").value, "draft@example.test");
  assert.equal(harness.element("password").value, "draft-password");
  assert.equal(providerCalls, 1);
  assert.match(harness.element("product-auth-buttons").innerHTML, /api\/auth\/google\/start/);
});

test("表示済みのフォームでログイン方法の再試行に成功したら、入力を保ってメール欄に戻る", async () => {
  let calls = 0;
  const harness = createHarness({ fetch: async () => {
    if (++calls === 2) throw new Error("provider unavailable");
    return Response.json({ providers: { google: true, chatgpt: false }, password: true });
  } });
  harness.api.renderLogin();
  harness.advanceTime(0);
  await waitForCondition(() => harness.element("login-form").hidden === false, "初回フォームの表示");
  harness.api.renderLogin();
  harness.advanceTime(0);
  await waitForCondition(() => harness.element("product-auth-retry").listeners.has("click"), "再試行の表示");
  harness.element("email").value = "synthetic@example.test";
  harness.element("password").value = "synthetic-password";
  harness.element("product-auth-retry").focus();
  harness.element("product-auth-retry").listeners.get("click")();
  await waitForCondition(() => harness.element("product-auth-buttons").innerHTML.includes("google/start"), "再試行の完了");
  assert.equal(harness.focusedId(), "email");
  assert.equal(harness.element("email").value, "synthetic@example.test");
  assert.equal(harness.element("password").value, "synthetic-password");
  assert.equal(calls, 3);
});

test("provider再取得成功時は表示済みpassword入力のフォーカスと値を保持する", async () => {
  const pending = deferred();
  let calls = 0;
  const harness = createHarness({ fetch: async () => {
    calls += 1;
    return calls === 1 ? Response.json({ providers: { google: true, chatgpt: false }, password: true }) : pending.promise;
  } });
  harness.api.renderLogin();
  harness.advanceTime(0);
  await waitForCondition(() => harness.element("login-form").hidden === false, "初回フォームが表示されませんでした");
  assert.equal(harness.focusedId(), "email");
  harness.api.renderLogin();
  harness.advanceTime(0);
  harness.element("email").value = "synthetic@example.test";
  harness.element("password").value = "synthetic-password";
  harness.element("password").focus();
  pending.resolve(Response.json({ providers: { google: false, chatgpt: true }, password: true }));
  await waitForCondition(() => harness.element("product-auth-buttons").innerHTML.includes("chatgpt/start"), "provider再取得が完了しませんでした");
  assert.equal(harness.focusedId(), "password");
  assert.equal(harness.element("email").value, "synthetic@example.test");
  assert.equal(harness.element("password").value, "synthetic-password");
});

function ownerTransferUiFixture({ confirmResult = true, transferResponse, currentUserRole = "owner" } = {}) {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const actorId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const targetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const session = { user: { id: actorId }, workspaces: [{ id: workspaceId, name: "営業部", slug: "sales", status: "active" }] };
  let transferred = false;
  const mutations = [];
  let reloads = 0;
  const harness = createHarness({ confirmResult, fetch: async (path, options) => {
    if (options.method === "POST") {
      assert.equal(path, `/api/workspaces/${workspaceId}/owner-transfer`);
      mutations.push(JSON.parse(options.body));
      const response = transferResponse ? await transferResponse() : Response.json({ status: "ok" });
      if (response.ok) transferred = true;
      return response;
    }
    assert.equal(path, `/api/workspaces/${workspaceId}/members`);
    reloads += 1;
    return Response.json({ workspaceId, currentUserRole: transferred ? "admin" : currentUserRole, members: [
      { userId: actorId, displayName: "実行者", role: transferred ? "admin" : currentUserRole, status: "active", joinedAt: "2026-11-08T00:00:00Z" },
      { userId: targetId, displayName: "移管先<担当>", role: transferred ? "owner" : "editor", status: "active", joinedAt: "2026-11-08T01:00:00Z" }
    ] });
  } });
  harness.api.replaceCurrentSession(session);
  harness.api.renderShell(session);
  return { harness, targetId, actorId, mutations, reloads: () => reloads };
}

test("owner transfer confirms target and demotion, POSTs once and reloads the changed role", async () => {
  const { harness, targetId, actorId, mutations, reloads } = ownerTransferUiFixture();
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "移管用一覧未読込");
  assert.match(harness.app.innerHTML, new RegExp('id="member-transfer-' + targetId + '"'));
  assert.doesNotMatch(harness.app.innerHTML, new RegExp('id="member-transfer-' + actorId + '"'));
  assert.match(harness.app.innerHTML, /移管先&lt;担当&gt;さんへ/);
  await harness.element("member-transfer-" + targetId).listeners.get("click")();
  assert.equal(harness.confirmationMessages.length, 1);
  assert.match(harness.confirmationMessages[0], /移管先<担当>/);
  assert.match(harness.confirmationMessages[0], /対象が管理責任者になり、自分は管理者になります/);
  assert.deepEqual(mutations, [{ targetUserId: targetId }]);
  assert.equal(reloads(), 2);
  assert.equal(harness.api.getWorkspaceMembersState().currentUserRole, "admin");
  assert.doesNotMatch(harness.app.innerHTML, /id="member-transfer-/);
});

test("cancelled owner transfer sends no POST", async () => {
  const { harness, targetId, mutations } = ownerTransferUiFixture({ confirmResult: false });
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "移管用一覧未読込");
  await harness.element("member-transfer-" + targetId).listeners.get("click")();
  assert.equal(mutations.length, 0);
  assert.equal(harness.api.getWorkspaceMembersState().currentUserRole, "owner");
});

for (const role of ["admin", "editor", "viewer"]) {
  test(`${role} has no owner transfer controls`, async () => {
    const { harness } = ownerTransferUiFixture({ currentUserRole: role });
    await harness.element("members-reload-button").listeners.get("click")();
    await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "移管用一覧未読込");
    assert.doesNotMatch(harness.app.innerHTML, /id="member-transfer-/);
  });
}

test("pending owner transfer disables controls and rejects duplicate clicks", async () => {
  const pending = deferred();
  const { harness, targetId, mutations } = ownerTransferUiFixture({ transferResponse: () => pending.promise });
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "移管用一覧未読込");
  const first = harness.element("member-transfer-" + targetId).listeners.get("click")();
  await waitForCondition(() => mutations.length === 1, "POST未実行");
  assert.match(harness.app.innerHTML, new RegExp('id="member-transfer-' + targetId + '"[^>]* disabled'));
  await harness.element("member-transfer-" + targetId).listeners.get("click")();
  assert.equal(mutations.length, 1);
  pending.resolve(Response.json({ status: "ok" }));
  await first;
});

test("unknown owner transfer result reloads the list without automatic retry", async () => {
  const { harness, targetId, mutations, reloads } = ownerTransferUiFixture({
    transferResponse: () => Response.json({ code: "OWNER_TRANSFER_UNAVAILABLE", message: "一覧を確認してください。" }, { status: 503 })
  });
  await harness.element("members-reload-button").listeners.get("click")();
  await waitForCondition(() => harness.api.getWorkspaceMembersState()?.status === "loaded", "移管用一覧未読込");
  await harness.element("member-transfer-" + targetId).listeners.get("click")();
  assert.equal(mutations.length, 1);
  assert.equal(reloads(), 2);
  assert.match(harness.app.innerHTML, /変更結果を一覧で確認してください/);
});
