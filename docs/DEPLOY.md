# 自托管雨室共读

应用含单一书库和阅读者身份。请在本机启动后通过有认证的反向代理访问；多个独立读者可以各自运行一份应用，使用各自的数据目录。前端和 API 都由 Node 服务提供，支持根路径或 `/reading/`。

## Nginx 示例

准备已有 HTTPS 的站点，创建一个只有自己能读取的 htpasswd 文件，并在应用的 `.env.read-along` 配置同一个公开域名。

```dotenv
READING_ALLOWED_ORIGINS=https://reading.example.org
```

在该 HTTPS 站点中配置路由。示例将书页、静态资源及 API 一起放在认证后。

```nginx
location = /reading { return 308 /reading/; }
location /reading/ {
    auth_basic "Private reading";
    auth_basic_user_file /etc/nginx/reading.htpasswd;
    client_max_body_size 50m;
    proxy_read_timeout 90s;
    proxy_set_header Host $http_host;
    proxy_pass http://127.0.0.1:18004;
}
```

在手机浏览器打开 `https://reading.example.org/reading/` 并登录。可以直接在手机书架点「AI 接入」，填自己的 API 地址、模型名称和密钥，测试连接后保存。也可以在电脑网页设置一次，再用手机访问同一个网址。键盘的动画细节会随 iOS、浏览器和输入法变化。

如需聊天时查找网页资料，可以在「AI 接入 → 联网搜索 · Tavily」验证并保存自己的 Tavily 密钥。手机和电脑访问同一套部署时共用这份配置。

## 可选桥接

- `READING_PUSH_WEBHOOK` 接收 `{source, text, createdAt}` JSON。这是阅读事件的推送入口，`text` 可能包括读到的段落。
- `SELF_CORE_URL` 和 `MAIN_CHAT_URL` 供已实现兼容接口的本地系统接入。只有显式配置才会联系这些服务；`MAIN_CHAT_SYNC_KEY` 是对应服务的共享密钥。日常阅读与模型对话可以独立运行。
