(() => {
const { apiFetch, clearSession, getToken, redirectByRole, saveSession } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const primaryInput = document.getElementById("login-phone");
  const secondaryInput = document.getElementById("login-password");
  const submitButton = document.getElementById("login-submit");
  const helpButton = document.getElementById("login-help");
  const helpPanel = document.getElementById("login-help-panel");
  const registerLink = document.getElementById("register-link");
  const toggleButton = document.getElementById("password-visibility");
  const inlineMsg = document.getElementById("login-inline-msg");

  function showInlineMsg(text, isError) {
    if (!inlineMsg) { return; }
    inlineMsg.textContent = text;
    inlineMsg.className = `text-sm text-center font-medium px-3 py-2 rounded-lg ${isError ? "bg-red-50 text-red-600 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"}`;
    inlineMsg.classList.remove("hidden");
    if (isError) {
      setTimeout(() => inlineMsg.classList.add("hidden"), 3500);
    }
  }
  const primaryLabel = primaryInput.closest(".flex.flex-col.gap-2")?.querySelector("label");
  const secondaryLabel = secondaryInput.closest(".flex.flex-col.gap-2")?.querySelector("label");
  const introText = document.querySelector("main p.text-slate-500");
  const titleNode = document.querySelector("main h1");
  const hintText = document.querySelector(".flex.items-center.justify-between span.text-slate-500");
  const assistLink = document.querySelector(".flex.items-center.justify-between a");
  const socialButtons = document.querySelectorAll(".flex.justify-center.gap-6 button");
  const footerLinks = document.querySelectorAll("footer a");

  const state = {
    mode: "login",
    registerStep: 0,
    pendingRegistration: {
      account: "",
      password: "",
    },
  };

  if (getToken()) {
    try {
      const payload = await apiFetch("/api/me", { method: "GET", headers: {} });
      redirectByRole(payload.user);
      return;
    } catch (_error) {
      clearSession();
    }
  }

  function setPasswordVisible(visible) {
    if (state.mode === "register" && state.registerStep === 1) {
      toggleButton.disabled = true;
      toggleButton.style.visibility = "hidden";
      return;
    }

    toggleButton.disabled = false;
    toggleButton.style.visibility = "visible";
    secondaryInput.type = visible ? "text" : "password";
    toggleButton.querySelector("span").textContent = visible ? "visibility_off" : "visibility";
  }

  function resetInputs() {
    primaryInput.value = "";
    secondaryInput.value = "";
    setPasswordVisible(false);
  }

  function render() {
    if (state.mode === "login") {
      titleNode.textContent = "欢迎回来";
      introText.textContent = "请使用账号或手机号登录。";
      primaryLabel.textContent = "账号或手机号";
      primaryInput.placeholder = "请输入账号或手机号";
      primaryInput.type = "text";
      secondaryLabel.textContent = "密码";
      secondaryInput.placeholder = "请输入密码";
      submitButton.textContent = "立即登录";
      registerLink.textContent = "立即注册新用户";
      hintText.textContent = "记住我";
      assistLink.textContent = "一键填充演示账号";
      setPasswordVisible(false);
      return;
    }

    titleNode.textContent = "注册新用户";
    if (state.registerStep === 0) {
      introText.textContent = "第一步：设置账号和登录密码。";
      primaryLabel.textContent = "账号";
      primaryInput.placeholder = "请输入新账号";
      primaryInput.type = "text";
      secondaryLabel.textContent = "密码";
      secondaryInput.placeholder = "请设置登录密码";
      submitButton.textContent = "下一步";
      registerLink.textContent = "返回登录";
      hintText.textContent = "账号将作为你的登录名";
      assistLink.textContent = "取消注册";
      setPasswordVisible(false);
      return;
    }

    introText.textContent = "第二步：填写手机号和收货地址。";
    primaryLabel.textContent = "手机号";
    primaryInput.placeholder = "请输入手机号";
    primaryInput.type = "tel";
    secondaryLabel.textContent = "收货地址";
    secondaryInput.placeholder = "请输入常用收货地址";
    submitButton.textContent = "完成注册";
    registerLink.textContent = "返回登录";
    hintText.textContent = "收货地址将直接用于下单配送";
    assistLink.textContent = "上一步";
    setPasswordVisible(false);
  }

  async function submitLogin() {
    submitButton.disabled = true;
    submitButton.textContent = "登录中...";
    try {
      const payload = await apiFetch("/api/login", {
        method: "POST",
        body: JSON.stringify({
          account: primaryInput.value.trim(),
          password: secondaryInput.value.trim(),
        }),
      });
      saveSession(payload.token, payload.user);
      redirectByRole(payload.user);
    } catch (error) {
      showInlineMsg(error.message, true);
      render();
    } finally {
      submitButton.disabled = false;
    }
  }

  async function submitRegister() {
    if (state.registerStep === 0) {
      const account = primaryInput.value.trim();
      const password = secondaryInput.value.trim();
      if (!account || !password) {
        showInlineMsg("请先填写账号和密码。", true);
        return;
      }
      state.pendingRegistration.account = account;
      state.pendingRegistration.password = password;
      state.registerStep = 1;
      resetInputs();
      render();
      primaryInput.focus();
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "注册中...";
    try {
      const payload = await apiFetch("/api/register", {
        method: "POST",
        body: JSON.stringify({
          account: state.pendingRegistration.account,
          password: state.pendingRegistration.password,
          phone: primaryInput.value.trim(),
          address: secondaryInput.value.trim(),
        }),
      });
      saveSession(payload.token, payload.user);
      redirectByRole(payload.user);
    } catch (error) {
      showInlineMsg(error.message, true);
      render();
    } finally {
      submitButton.disabled = false;
    }
  }

  async function handleSubmit() {
    if (state.mode === "login") {
      await submitLogin();
      return;
    }

    await submitRegister();
  }

  helpButton?.addEventListener("click", () => {
    if (!helpPanel) { return; }
    helpPanel.classList.toggle("hidden");
  });

  toggleButton?.addEventListener("click", () => {
    const isPassword = secondaryInput.type === "password";
    setPasswordVisible(isPassword);
  });

  submitButton?.addEventListener("click", handleSubmit);
  [primaryInput, secondaryInput].forEach((input) => {
    input?.addEventListener("keydown", async (event) => {
      if (event.key === "Enter") {
        await handleSubmit();
      }
    });
  });

  assistLink?.addEventListener("click", (event) => {
    event.preventDefault();
    if (state.mode === "login") {
      primaryInput.value = "13800000001";
      secondaryInput.value = "123456";
      primaryInput.focus();
      return;
    }

    if (state.registerStep === 0) {
      state.mode = "login";
      state.registerStep = 0;
      state.pendingRegistration = { account: "", password: "" };
      resetInputs();
      render();
      return;
    }

    state.registerStep = 0;
    primaryInput.value = state.pendingRegistration.account;
    secondaryInput.value = state.pendingRegistration.password;
    render();
  });

  registerLink?.addEventListener("click", (event) => {
    event.preventDefault();
    state.mode = state.mode === "login" ? "register" : "login";
    state.registerStep = 0;
    state.pendingRegistration = { account: "", password: "" };
    resetInputs();
    render();
    primaryInput.focus();
  });

  socialButtons.forEach((button, index) => {
    button.addEventListener("click", async () => {
      const presets = [
        { account: "13800000002", password: "123456" },
        { account: "13800000003", password: "123456" },
      ];
      const preset = presets[index];
      if (!preset) {
        return;
      }

      primaryInput.value = preset.account;
      secondaryInput.value = preset.password;
      state.mode = "login";
      render();
      await submitLogin();
    });
  });

  footerLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
    });
  });

  render();
});
})();
