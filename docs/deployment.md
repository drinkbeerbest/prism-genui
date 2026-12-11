# 部署指南

## 本地开发

使用 Node.js 24 LTS 和支持 IndexedDB 的现代浏览器。Node.js 22.19 及以上的 22.x 也受运行时依赖支持。

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

访问 [http://localhost:3000](http://localhost:3000)。Prism Demo 不依赖模型服务。接入真实模型时，在设置中输入自己的 Key。

## Node.js 生产部署

```sh
npm ci
npm run build
npm run start -- --hostname 0.0.0.0 --port 3000
```

启动生产服务器后，在网关配置 TLS。确保服务端可以访问选定的 HTTPS 模型服务。使用支持响应流的反向代理或 PaaS，关闭 `/api/chat` 的响应缓冲，允许 8 MB 的 JSON 请求并将上游读取超时设在 90 秒以上。在应用进程外做公共部署所需的访问控制和请求限流。Prism 本身不会创建用户账户。

例如，Nginx 可以将以下配置放入现有 HTTPS server 区块中。

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location /api/chat {
    client_max_body_size 8m;
    proxy_read_timeout 100s;
    proxy_buffering off;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_pass http://127.0.0.1:3000;
}
```

如果部署到 Vercel，选择 Next.js 预设，并确认函数执行时长及平台请求大小足以覆盖使用情景。Vercel 函数未部署在用户设备上，无法访问该设备的 Ollama 环回地址。静态站点托管无法提供模型转发 Route。应用无需配置数据库。

若运行环境配置了出站 HTTPS 代理，Prism 会对内置服务商遵循 `HTTPS_PROXY` 与 `NO_PROXY`。自定义 HTTPS 端点默认使用安全 DNS 校验后直连。必须经出站代理的自定义域名可以由部署者设为 `PRISM_PROXY_HOSTS=models.example.com,api.other.example.com`。这里只填写信任其 DNS 和代理路由的精确公开域名。

## Ollama

当 Next.js 和 Ollama 使用同一网络命名空间时，选择 `Ollama` 并使用默认地址 `http://127.0.0.1:11434`。输入 Ollama 中已经拉取的模型名。模型使用容器或部署内网服务时，在 Prism 服务端设置 `PRISM_OLLAMA_URL`，并在界面填入相同的 Base URL。

```sh
PRISM_OLLAMA_URL=http://ollama:11434 npm run start -- --hostname 0.0.0.0 --port 3000
```

管理员仅应将可信 Ollama 服务配置为私网例外。若实例连接了私有模型，应限制可以访问 Prism 的人员。

## 发布前验证

运行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 和 `npm run test:e2e`。先打开公开的演示页验证流式交互，再用有权限的模型账号确认具体模型名和媒体能力。任务临时预览与长期生产部署分开管理。
