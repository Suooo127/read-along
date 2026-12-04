(() => {
  const dialog = document.getElementById("ai-model-settings");
  const form = document.getElementById("ai-model-form");
  const close = document.getElementById("ai-model-close");
  const test = document.getElementById("ai-model-test");
  const clear = document.getElementById("ai-model-clear");
  const state = document.getElementById("ai-model-state");
  const result = document.getElementById("ai-model-result");
  const fields = form.elements;
  const tavilyForm = document.getElementById("tavily-form");
  const tavilyField = tavilyForm.elements.apiKey;
  const tavilyState = document.getElementById("tavily-state");
  const tavilyResult = document.getElementById("tavily-result");
  const tavilyClear = document.getElementById("tavily-clear");
  const controls = [...fields, ...tavilyForm.elements, close];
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

  function showTavilyStatus(settings) {
    tavilyField.value = "";
    tavilyClear.hidden = settings.source !== "web";
    tavilyState.textContent = {
      web: "已接入 Tavily。",
      environment: "当前使用服务端配置的 Tavily 密钥。"
    }[settings.source] || "尚未接入 Tavily。";
  }

  async function run(message, action, feedback = result) {
    if (busy) return;
    busy = true;
    feedback.textContent = message;
    for (const control of controls) control.disabled = true;
    try {
      await action();
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      for (const control of controls) control.disabled = false;
      busy = false;
    }
  }

  document.getElementById("ai-model-open").addEventListener("click", () => {
    if (dialog.open) return;
    form.reset();
    tavilyForm.reset();
    clear.hidden = true;
    tavilyClear.hidden = true;
    state.textContent = "";
    tavilyState.textContent = "";
    tavilyResult.textContent = "";
    dialog.showModal();
    void run("正在读取设置…", async () => {
      await Promise.all([
        apiGet("/ai-model").then(settings => {
          showStatus(settings);
          result.textContent = "";
        }).catch(error => { result.textContent = error.message; }),
        apiGet("/tavily-settings").then(showTavilyStatus)
          .catch(error => { tavilyResult.textContent = error.message; })
      ]);
    });
  });

  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    fields.apiKey.value = "";
    tavilyField.value = "";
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
  tavilyForm.addEventListener("submit", event => {
    event.preventDefault();
    const apiKey = tavilyField.value.trim();
    void run("正在验证 Tavily…", async () => {
      showTavilyStatus(await apiPost("/tavily-settings", { apiKey }));
      tavilyResult.textContent = "已保存。聊天时可以点「联网」。";
    }, tavilyResult);
  });
  tavilyClear.addEventListener("click", () => {
    if (!confirm("移除在网页上保存的 Tavily 密钥？")) return;
    void run("正在移除…", async () => {
      showTavilyStatus(await apiDelete("/tavily-settings"));
      tavilyResult.textContent = "已移除网页保存的 Tavily 密钥。";
    }, tavilyResult);
  });
})();
