# 架构与协议

## 数据流

```mermaid
flowchart LR
    A[React 工作台] -->|消息、模型配置、凭据| B[Next.js Chat Route]
    B --> C[模型适配器]
    C -->|流式 API| D[模型提供商]
    C -->|规范化 NDJSON| A
    A --> E[Markdown 与协议块解析]
    E --> F[Zod 校验]
    F --> G[白名单 React 组件]
    G --> H[本地状态与表达式]
    H --> G
    A --> I[浏览器 IndexedDB]
```

- `app/api/chat/route.ts` 验证请求，经用户配置的模型 API 获取回复，并流式返回 `delta`、`notice`、`error` 和 `done` 事件。请求取消会传给上游。`app/api/probe/route.ts` 通过只读的模型列表请求检查服务地址和凭据。
- `lib/chat/adapters.ts` 把消息映射到四种传输接口，并把上游差异收敛为文本流。支持的模型可调用 `render_ui`，参数 `spec` 是一个序列化的 UI 文档。单次请求遭遇工具参数拒绝时会以文本协议再试一次。工具调用仅产生本地 UI，适配器不会执行模型生成的工具代码。
- `lib/genui/parse.ts` 识别独立的 `genui` 围栏。合法的完整文档即便少了闭围栏也可在流结束后恢复。损坏的块会以可展开的文本呈现，其他块和正文继续渲染。
- `lib/genui/schema.ts` 和 `runtime.ts` 定义版本与白名单，验证节点、状态引用目标、图表数据形状和图的边。表达式通过操作符表解释。计算预算、AST 深度、文档长度、节点数和采样数量都有上限。
- `components/ui-renderer.tsx` 把有效组件映射为 React 元素。组件可嵌套，输入、滑块、选项和按钮可修改文档声明的状态。图表和指标读取同一份状态。React 错误边界保护同一消息里的其他组件。
- `components/workspace-state.ts` 管理当前会话、重试和停止。IndexedDB 写入串行排队，生成开始时保存用户消息，结束、停止或出错时保存已经收到的回复。

## 协议 1.0

顶层必填字段为 `version` 和 `root`。可选的 `state` 保存原始值，`computed` 保存派生表达式。键名使用 ASCII 字母开头并且不可重复。根节点和子节点都使用 `type` 区分。未声明的属性、组件以及协议版本会被拒绝。

| 功能 | 组件或表达式 |
| --- | --- |
| 布局 | `panel`，以及 `layout` 的 `stack`、`grid` 和双列 `split` |
| 内容 | `text`、`image`、`metric`、`progress` |
| 图形 | `chart`、`graph`、`timeline` |
| 输入 | `slider`、`input`、`select`、`radio`、`checkbox` |
| 事件 | 修改绑定值、按钮的 `set`、`reset` 和 `animate` |
| 计算 | 标量、`{"ref":"key"}`、带 `op` 和 `args` 的表达式 |

表达式支持四则运算、幂、余数、三角函数、有限数字比较、布尔运算和条件分支。循环引用、除零和非法数值显示为短横线。图表可使用有限的常量数组，或定义一个从 `from` 到 `to` 的局部变量并计算 `x`、`y`。控件与推导值在前端内存中联动。系统提示词的完整组件目录位于 `lib/chat/prompt.ts`，可运行示例在 `lib/chat/examples.ts`。

扩展需要开发者在 `components/ui-renderer.tsx` 注册带命名空间的组件名、Zod 属性 Schema 和可信渲染函数，再更新系统提示词。内置的 `prism:note` 展示了小型扩展。注册发生在构建时，模型只能引用已经注册的名字。

## 安全边界

- 模型提供的是数据。渲染器禁止原始 HTML，不接受脚本、任意 HTML iframe、任意 ECharts 配置和 JavaScript 表达式。Markdown 链接只接受经过检查的公开 HTTPS URL。KaTeX 关闭信任并限制宏展开。
- API Key 不进入提示词、历史持久化或导出。上游认证头由适配器设置，日志和返回错误不包含上游响应原文。回复还对匹配当前 Key 的字符串做流式替换。服务端转发层和所选提供商都能读到请求内容。
- 自定义模型服务需要公开 HTTPS 地址，限制为 443 端口。直连时服务端拒绝私有地址和混合私有 DNS 结果，使用校验后的 IP 建立连接并保留 TLS 主机验证。配置出站代理时，内置服务商和部署者信任的精确域名使用代理的 DNS 与网络策略。所有模型连接拒绝 URL 凭据、查询参数和重定向。私网 Ollama 仅使用固定部署地址。
- 远程图片需用户点击才加载，浏览器不发送跨域凭据或 Referrer。模型可以提供链接文本，浏览器只有在用户点击后才访问目标。文件存储在浏览器，并受类型、数量和体积限制。
- 生产 CSP 使用每请求 nonce，阻止模型创建 iframe、脚本和额外网络连接。当前版本不接收自定义 HTML 或 JavaScript。后续版本若支持可执行内容，需使用独立的不透明源沙箱、默认禁网和最小权限消息桥。

## 技术调研与取舍

| 方案 | 观察 | Prism 的选择 |
| --- | --- | --- |
| A2UI | Apache-2.0。使用声明式消息、组件目录与客户端安全渲染，适合跨客户端复用。 | 沿用目录和数据化渲染原则。当前采用独立的小型版本化协议，保留向标准转换的接入点。 |
| assistant-ui | MIT。React 聊天原语与运行时适配成熟，支持 Vercel AI SDK、AG-UI 与定制运行时。 | 复用 React Markdown、IndexedDB 等成熟库，自建较薄的会话控制层，以控制按块流式解析与完全本地的会话存储。 |
| CopilotKit | MIT。提供面向 Agent 的前后台集成与 AG-UI 事件，支持 A2UI。 | 目前直接面对 BYOK 模型接口与本地组件交互。客户端和模型适配层可独立扩展。 |
| Vercel AI SDK 与 Mermaid | AI SDK 提供统一模型接口。Mermaid 提供文本图语言和丰富的静态图。 | 使用薄适配层覆盖现有的四种线协议、私网防护与原生工具降级。用声明式节点、边和 ECharts/React 实现图表与可操作节点。 |
| Tailwind 与 shadcn/ui | 适合通用样式和项目级组件复用。 | 使用原生表单、对话框和设计变量，减少首版样式依赖，并保持独立的布局和主题。 |

上游参考见 [A2UI](https://github.com/a2ui-project/a2ui)、[assistant-ui](https://github.com/assistant-ui/assistant-ui) 和 [CopilotKit](https://github.com/CopilotKit/CopilotKit)。
