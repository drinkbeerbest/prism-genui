# 验收测试报告

执行日期为 2026-12-11。环境为 Linux、Node.js 24.22.3、Chromium 156 与 Next.js 生产构建。

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run lint` | 通过 |
| `npm run build` | 通过 |
| `npm test` | 29 项通过 |
| `npm run test:e2e` | 11 项通过 |
| `npm audit --omit=dev` | 检测到 0 项生产依赖漏洞 |

## 场景结果

| 场景 | 验证内容 |
| --- | --- |
| 梯度下降 | 学习率变化更新采样轨迹和损失，迭代动画可播放，图表数据可查看。 |
| AI 模型比较 | 切换维度会更改图表数据，示例分数有明确说明。 |
| Transformer | 流程图渲染，键盘可选节点并阅读其说明。 |
| 复利计算 | 修改本金和利率会即时更新结果，正文公式正常渲染。 |
| 学习计划 | 勾选更新进度，重置恢复初始状态。 |
| 普通概念问题 | 过拟合的说明以 Markdown 流式显示。 |
| 非法与不完整输出 | 浏览器可读到失败块前后的正文，解析器可恢复缺少闭围栏的合法 JSON，并拒绝过深文档和未知版本。 |
| 请求失败与流中断 | 错误提示和重试可用，流中断保留已接收的正文，用户可主动停止生成。 |
| 工作区与隐私 | 验证对话刷新恢复、重命名、导出、附件下载、Key 刷新清空、手机导航与深色主题。 |

## 实测范围

浏览器验收使用 Prism Demo 和生产 Route。接口测试使用模拟的 OpenAI、DeepSeek、Kimi、兼容 API、Claude、Gemini 与 Ollama 响应，覆盖 SSE、NDJSON、结构化工具参数、附件与降级。还检查了外部地址限制、上下文限制及跨数据块的凭据替换。

Cloud 预览对 OpenAI 端点进行了一次无凭据连通性检查，应用收到了预期的认证错误。环境没有真实模型 API Key，尚未验证各提供商的认证后回答质量、账户额度、实际请求开销或特定模型的原生工具与多模态能力。

## Docker 验收

在 Linux Docker Engine 29.9.2、Docker Compose 2.40.3 环境中完成镜像构建和启动。镜像使用 Node.js 24.24.0。Compose 健康检查通过，容器以普通用户运行，并通过映射的本机端口接受浏览器请求。

对运行中的容器执行了全部 11 项 Chromium 验收测试。还使用容器内的模拟 Ollama 服务验证了模型请求转发和 NDJSON 流式回复。构建环境的代理 CA 通过 BuildKit 临时挂载，仅在 npm 安装步骤使用。

## 复现

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

浏览器测试会在 3100 端口启动生产服务。可以用 `PRISM_TEST_URL` 复用验证过的服务，并用 `PRISM_BROWSER_EXECUTABLE` 指定已安装的 Chromium。
