(() => {
const { apiFetch, getToken, redirectByRole, saveSession } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const phoneInput = document.getElementById("login-phone");
  const passwordInput = document.getElementById("login-password");
  const submitButton = document.getElementById("login-submit");
  const helpButton = document.getElementById("login-help");
  const registerLink = document.getElementById("register-link");
  const toggleButton = document.getElementById("password-visibility");

  if (getToken()) {
    try {
      const payload = await apiFetch("/api/me", { method: "GET", headers: {} });
      redirectByRole(payload.user);
      return;
    } catch (_error) {
      window.WaimaiApp.clearSession();
    }
  }

  helpButton?.addEventListener("click", () => {
    window.alert(
      [
        "演示账号：",
        "用户端：13800000001 / 123456",
        "商家端：13800000002 / 123456",
        "管理员：13800000003 / 123456",
      ].join("\n"),
    );
  });

  toggleButton?.addEventListener("click", () => {
    const isPassword = passwordInput.type === "password";
    passwordInput.type = isPassword ? "text" : "password";
    toggleButton.querySelector("span").textContent = isPassword ? "visibility_off" : "visibility";
  });

  async function doLogin() {
    submitButton.disabled = true;
    submitButton.textContent = "登录中...";
    try {
      const payload = await apiFetch("/api/login", {
        method: "POST",
        body: JSON.stringify({
          phone: phoneInput.value.trim(),
          password: passwordInput.value.trim(),
        }),
      });
      saveSession(payload.token, payload.user);
      redirectByRole(payload.user);
    } catch (error) {
      window.alert(error.message);
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "立即登录";
    }
  }

  submitButton?.addEventListener("click", doLogin);
  passwordInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      doLogin();
    }
  });

  registerLink?.addEventListener("click", async (event) => {
    event.preventDefault();
    const name = window.prompt("请输入注册姓名", "新用户");
    if (!name) {
      return;
    }
    const phone = window.prompt("请输入手机号", "");
    if (!phone) {
      return;
    }
    const password = window.prompt("请设置登录密码", "123456");
    if (!password) {
      return;
    }

    try {
      const payload = await apiFetch("/api/register", {
        method: "POST",
        body: JSON.stringify({ name, phone, password }),
      });
      saveSession(payload.token, payload.user);
      redirectByRole(payload.user);
    } catch (error) {
      window.alert(error.message);
    }
  });
});
})();
