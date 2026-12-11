# 部署指南

## Docker Compose

准备 Docker 和 Compose 子命令。下载或克隆仓库后，在项目根目录启动。

```sh
docker compose up -d --build
```

首次构建会从 Docker Hub 和 npm 仓库获取镜像和依赖。后续启动可复用本地镜像。在浏览器打开 [http://localhost:3000](http://localhost:3000) 即可使用 Prism Demo。API Key 在界面中填写，会话和设置保存在浏览器，容器无需挂载数据库或聊天目录。

镜像分为构建和运行两个阶段。运行阶段以普通用户启动 Next.js 独立产物，并用 HTTP 健康检查确认应用可访问。

| 操作 | 命令 |
| --- | --- |
| 查看服务状态 | `docker compose ps` |
| 查看日志 | `docker compose logs -f prism` |
| 使用 3001 端口 | `PRISM_HOST_PORT=3001 docker compose up -d` |
| 更新 | 获取新源码后执行 `docker compose up -d --build` |
| 停止 | `docker compose down` |

默认绑定到 `127.0.0.1`，适用于本机使用或由同机反向代理提供访问。部署到其他地址时，可以设置 `PRISM_BIND_ADDRESS`。Windows、macOS 和 Linux 都可以在项目目录的 `.env` 文件中设置端口和地址，再运行 `docker compose up -d`。对外访问的 TLS、流式转发和访问控制见下文。

若出站代理要求为 npm 仓库添加自有 CA，可在构建时通过 BuildKit 挂载 PEM 文件。证书只用于安装步骤。

```sh
docker build --secret id=npm_ca,src=/path/to/proxy-ca.pem -t prism-genui:local .
docker compose up -d --no-build
```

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

## 反向代理

Docker 和 Node.js 部署都可通过下述方式对外提供服务。在网关配置 TLS。确保服务端可以访问选定的 HTTPS 模型服务。关闭 `/api/chat` 的响应缓冲，允许 8 MB 的 JSON 请求并将上游读取超时设在 90 秒以上。公共实例的访问控制和请求限流可在网关配置。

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

在 Docker 中，`127.0.0.1` 指 Prism 容器。Ollama 可以运行在同一 Docker 网络的另一容器中，Prism 通过它的服务名访问。将双方加入同一网络，将 `PRISM_OLLAMA_URL` 设为该服务地址，例如 `http://ollama:11434`，然后在 Prism 的 Ollama 设置中使用相同地址。若 Ollama 已运行在宿主机，使用容器能访问的宿主机地址。在 Docker Desktop 中通常是 `http://host.docker.internal:11434`，并确保 Ollama 监听容器可访问的接口。

## 发布前验证

运行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 和 `npm run test:e2e`。先打开公开的演示页验证流式交互，再用有权限的模型账号确认具体模型名和媒体能力。任务临时预览与长期生产部署分开管理。
