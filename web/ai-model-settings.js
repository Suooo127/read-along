(() => {
  const dialog = document.getElementById("ai-model-settings");
  const form = dialog.querySelector("form");
  const close = document.getElementById("ai-model-close");
  const test = document.getElementById("ai-model-test");
  const clear = document.getElementById("ai-model-clear");
  const state = document.getElementById("ai-model-state");
  const result = document.getElementById("ai-model-result");
  const fields = form.elements;
  let busy = false;

  function showStatus(settings) {
    fields.baseURL.value = settings.baseURL || "";
    fields.model.value = settings.model || "";
    fields.apiKey.value = "";
    clear.hidden = settings.source !== "web";
    state.textContent = {
      web: "已使用网页保存的模型配置。",
      environment: "当前使用服务器配置。保存网页配置后会优先使用这里填写的模型。"
    }[settings.source] || "尚未接入模型。";
  }

  async function run(message, action) {
    if (busy) return;
    busy = true;
    result.textContent = message;
    for (const field of fields) field.disabled = true;
    try {
      await action();
    } catch (error) {
      result.textContent = error.message;
    } finally {
      for (const field of fields) field.disabled = false;
      busy = false;
    }
  }

  document.getElementById("ai-model-open").addEventListener("click", () => {
    if (dialog.open) return;
    form.reset();
    clear.hidden = true;
    state.textContent = "";
    dialog.showModal();
    void run("正在读取设置…", async () => {
      showStatus(await apiGet("/ai-model"));
      result.textContent = "";
    });
  });

  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    fields.apiKey.value = "";
    if (document.activeElement === document.body) {
      document.getElementById("live-shelf-frame").contentDocument?.querySelector(".ai-model-trigger")?.focus();
    }
  });

  function submit(testOnly) {
    if (!form.reportValidity()) return;
    const settings = Object.fromEntries(new FormData(form));
    void run(testOnly ? "正在测试连接…" : "正在保存…", async () => {
      if (testOnly) {
        await apiPost("/ai-model/test", settings);
        result.textContent = "连接成功。点「保存」启用这套配置。";
      } else {
        showStatus(await apiPost("/ai-model", settings));
        result.textContent = "已保存，可以开始共读。";
      }
    });
  }

  test.addEventListener("click", () => submit(true));
  form.addEventListener("submit", event => {
    event.preventDefault();
    submit(false);
  });
  clear.addEventListener("click", () => {
    if (!confirm("移除在网页上保存的模型配置？")) return;
    void run("正在移除…", async () => {
      showStatus(await apiDelete("/ai-model"));
      result.textContent = "已移除网页配置。";
    });
  });
})();
