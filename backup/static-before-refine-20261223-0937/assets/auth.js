(() => {
  "use strict";

  const PROFILE_KEY = "zhiyu.profile";
  const $ = (id) => document.getElementById(id);
  const shell = $("authShell");
  const tabLogin = $("tabLogin");
  const tabRegister = $("tabRegister");
  const loginForm = $("loginForm");
  const registerForm = $("registerForm");
  const loginSwitch = $("loginSwitch");
  const registerSwitch = $("registerSwitch");
  const loginSubmit = $("loginSubmit");
  const registerSubmit = $("registerSubmit");
  const msg = $("msg");
  const quality = $("regPasswordQuality");
  const qualityText = $("passwordQualityText");
  let mode = "login";
  let busy = false;
  let noticeTimer = 0;

  const copy = {
    login: ["欢迎回到知屿", "使用手机号和密码登录，继续你的学务旅程。", "登录｜知屿学务"],
    register: ["从这一刻，开始记录", "填写几项基本信息，创建你的学生账号并直接进入学务台。", "创建学生账号｜知屿学务"]
  };

  function showAlert(kind, text) {
    window.clearTimeout(noticeTimer);
    msg.className = `auth-alert ${kind}`;
    msg.querySelector("use").setAttribute("href", kind === "error" ? "#i-alert" : kind === "success" ? "#i-check" : "#i-info");
    msg.querySelector("span").textContent = text;
    msg.hidden = false;
  }

  function hideAlert() {
    window.clearTimeout(noticeTimer);
    msg.hidden = true;
    msg.querySelector("span").textContent = "";
  }

  function setFieldError(input, message) {
    const field = input.closest(".form-field");
    const error = field.querySelector(".field-error");
    field.classList.toggle("has-error", Boolean(message));
    input.setAttribute("aria-invalid", message ? "true" : "false");
    error.textContent = message || "";
  }

  function clearErrors(form) {
    form.querySelectorAll(".field-error").forEach((node) => { node.textContent = ""; });
    form.querySelectorAll(".has-error").forEach((node) => node.classList.remove("has-error"));
    form.querySelectorAll("[aria-invalid]").forEach((node) => node.setAttribute("aria-invalid", "false"));
  }

  function resetPasswordVisibility() {
    document.querySelectorAll("[data-toggle-password]").forEach((button) => {
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "显示密码");
      $(button.dataset.togglePassword).type = "password";
    });
  }

  function clearCredentials() {
    ["loginPassword", "regPassword", "regConfirm"].forEach((id) => { $(id).value = ""; });
    resetPasswordVisibility();
    updateQuality();
  }

  function applyMode(nextMode, updateLocation = true) {
    mode = nextMode === "register" ? "register" : "login";
    const registering = mode === "register";
    shell.dataset.mode = mode;
    tabLogin.setAttribute("aria-selected", String(!registering));
    tabRegister.setAttribute("aria-selected", String(registering));
    tabLogin.tabIndex = registering ? -1 : 0;
    tabRegister.tabIndex = registering ? 0 : -1;
    loginForm.hidden = registering;
    registerForm.hidden = !registering;
    loginSwitch.hidden = registering;
    registerSwitch.hidden = !registering;
    $("authTitle").textContent = copy[mode][0];
    $("authLead").textContent = copy[mode][1];
    document.title = copy[mode][2];
    clearErrors(loginForm);
    clearErrors(registerForm);
    clearCredentials();
    if (updateLocation) {
      const url = new URL(window.location.href);
      url.searchParams.delete("reason");
      url.searchParams.delete("tab");
      if (registering) url.searchParams.set("mode", "register");
      else url.searchParams.delete("mode");
      window.history.replaceState(null, "", url);
    }
  }

  function switchMode(nextMode, focus = true) {
    if (busy || nextMode === mode) return;
    applyMode(nextMode);
    hideAlert();
    if (focus) {
      window.requestAnimationFrame(() => $(mode === "register" ? "regStudentNo" : "loginPhone").focus());
    }
  }

  function updateQuality() {
    const value = $("regPassword").value;
    let score = 0;
    let label = "不限制复杂格式，适合自己、记得住就好";
    if (value) {
      const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((rule) => rule.test(value)).length;
      if (value.length >= 10 && variety >= 3) {
        score = 3;
        label = "组合丰富，请妥善记住";
      } else if (value.length >= 8 || variety >= 2) {
        score = 2;
        label = "稳健组合，请妥善记住";
      } else {
        score = 1;
        label = "简短密码 · 仍可使用，请妥善记住";
      }
    }
    quality.dataset.score = String(score);
    qualityText.textContent = label;
  }

  function setBusy(button, loading, label) {
    button.disabled = loading;
    button.classList.toggle("is-loading", loading);
    button.setAttribute("aria-busy", String(loading));
    button.querySelector(".submit-label").textContent = label;
  }

  function rememberProfile(student) {
    if (!student || typeof student !== "object") return;
    const profile = {
      id: student.id ?? null,
      studentNo: String(student.studentNo ?? ""),
      name: String(student.name ?? student.studentNo ?? ""),
      phone: String(student.phone ?? ""),
      gender: student.gender ?? null,
      classId: student.classId ?? null,
      score: student.score ?? null
    };
    try { window.sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (_) { /* Private mode: dashboard can still read the live roster. */ }
  }

  async function requestAuth(path, payload) {
    let response;
    try {
      response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch (_) {
      return { ok: false, kind: "network", message: "暂时连接不上知屿，请检查网络或稍后再试。" };
    }
    let body = null;
    try { body = await response.json(); } catch (_) { /* A gateway may return HTML on failure. */ }
    if (!response.ok) {
      return {
        ok: false,
        kind: "http",
        message: (body && typeof body.msg === "string" && body.msg) || (response.status === 401 ? "身份校验失败，请重新尝试。" : "服务暂时开了小差，请稍后再试。")
      };
    }
    if (!body || body.code !== 200) {
      return { ok: false, kind: "business", message: (body && typeof body.msg === "string" && body.msg) || "操作没有完成，请稍后再试。" };
    }
    return { ok: true, data: body.data, message: body.msg || "" };
  }

  function validateLogin() {
    const phone = $("loginPhone");
    const password = $("loginPassword");
    let first = null;
    const phoneError = !phone.value.trim() ? "请输入手机号" : phone.value.trim().length > 20 ? "手机号最多 20 个字符" : "";
    const passwordError = !password.value.trim() ? "请输入密码" : password.value.length > 72 ? "密码最多 72 个字符" : "";
    setFieldError(phone, phoneError);
    setFieldError(password, passwordError);
    if (phoneError) first ||= phone;
    if (passwordError) first ||= password;
    if (first) first.focus();
    return !first;
  }

  function validateRegister() {
    const studentNo = $("regStudentNo");
    const phone = $("regPhone");
    const password = $("regPassword");
    const confirm = $("regConfirm");
    const studentNoValue = studentNo.value.trim();
    const phoneValue = phone.value.trim();
    const errors = [];
    const noError = !studentNoValue ? "请输入学号" : studentNoValue.length > 32 ? "学号最多 32 个字符" : "";
    const phoneError = !phoneValue ? "请输入手机号" : phoneValue.length > 20 ? "手机号最多 20 个字符" : "";
    const passwordError = !password.value.trim() ? "请设置登录密码" : password.value.length > 72 ? "密码最多 72 个字符" : "";
    const confirmError = !confirm.value ? "请再次输入密码" : confirm.value !== password.value ? "两次输入的密码不一致" : "";
    setFieldError(studentNo, noError);
    setFieldError(phone, phoneError);
    setFieldError(password, passwordError);
    setFieldError(confirm, passwordError ? "" : confirmError);
    errors.push([studentNo, noError], [phone, phoneError], [password, passwordError], [confirm, passwordError ? "" : confirmError]);
    const first = errors.find((item) => item[1]);
    if (first) first[0].focus();
    return !first;
  }

  function focusRelevantField(form, serverMessage) {
    if (form === loginForm) {
      const target = serverMessage.includes("手机号") && !serverMessage.includes("密码") ? $("loginPhone") : $("loginPassword");
      target.focus();
      if (target.type === "password") target.select();
    } else {
      const target = serverMessage.includes("手机号") ? $("regPhone") : serverMessage.includes("编号") ? $("regStudentNo") : $("regPassword");
      target.focus();
    }
  }

  tabLogin.addEventListener("click", () => switchMode("login"));
  tabRegister.addEventListener("click", () => switchMode("register"));
  document.querySelectorAll("[data-switch-mode]").forEach((button) => {
    button.addEventListener("click", () => switchMode(button.dataset.switchMode));
  });
  [tabLogin, tabRegister].forEach((tab) => {
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = tab === tabLogin ? "register" : "login";
      switchMode(next, false);
      $(mode === "register" ? "tabRegister" : "tabLogin").focus();
    });
  });

  document.querySelectorAll("[data-toggle-password]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = $(button.dataset.togglePassword);
      const show = button.getAttribute("aria-pressed") !== "true";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
      input.focus({ preventScroll: true });
    });
  });

  [loginForm, registerForm].forEach((form) => {
    form.addEventListener("input", (event) => {
      const field = event.target.closest(".form-field.has-error");
      if (field) setFieldError(event.target, "");
      if (event.target === $("regPassword")) {
        updateQuality();
        if ($("regConfirm").value && $("regConfirmField").classList.contains("has-error")) {
          setFieldError($("regConfirm"), $("regConfirm").value === event.target.value ? "" : "两次输入的密码不一致");
        }
      }
    });
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    hideAlert();
    clearErrors(loginForm);
    if (!validateLogin()) {
      showAlert("error", "请先补全标出的信息，再继续登录。");
      return;
    }
    busy = true;
    setBusy(loginSubmit, true, "正在核对身份…");
    const result = await requestAuth("/api/auth/login", {
      phone: $("loginPhone").value.trim(),
      password: $("loginPassword").value
    });
    if (result.ok) {
      rememberProfile(result.data);
      showAlert("success", "登录成功，正在进入你的学务台…");
      setBusy(loginSubmit, true, "欢迎回来，即将抵达…");
      window.setTimeout(() => window.location.assign("/students.html"), 380);
      return;
    }
    busy = false;
    setBusy(loginSubmit, false, "进入学务台");
    showAlert("error", result.message);
    focusRelevantField(loginForm, result.kind === "business" ? result.message : "");
  });

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    hideAlert();
    clearErrors(registerForm);
    if (!validateRegister()) {
      showAlert("error", "请先检查并补全标出的信息，再创建账号。");
      return;
    }
    busy = true;
    setBusy(registerSubmit, true, "正在创建你的账号…");
    const result = await requestAuth("/api/auth/register", {
      studentNo: $("regStudentNo").value.trim(),
      phone: $("regPhone").value.trim(),
      password: $("regPassword").value
    });
    if (result.ok) {
      rememberProfile(result.data);
      showAlert("success", "账号创建成功，正在为你打开学务台…");
      setBusy(registerSubmit, true, "欢迎加入知屿，即将抵达…");
      window.setTimeout(() => window.location.assign("/students.html"), 450);
      return;
    }
    busy = false;
    setBusy(registerSubmit, false, "创建账号并进入学务台");
    showAlert("error", result.message);
    focusRelevantField(registerForm, result.kind === "business" ? result.message : "");
  });

  const params = new URLSearchParams(window.location.search);
  const initial = params.get("mode") === "register" || params.get("tab") === "register" ? "register" : "login";
  applyMode(initial, false);
  if (params.get("reason") === "expired") showAlert("info", "登录会话已结束，请重新登录后继续。");
  else if (params.get("reason") === "logout") showAlert("success", "你已安全退出，期待下次再见。");
})();
