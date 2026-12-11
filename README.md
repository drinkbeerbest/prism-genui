# Prism

Prism 是一个开源的多模型 AI 对话工作台。模型可以在 Markdown 回复中加入可操作的图表、结构图、表单和模拟器。用户可以用自己的 API Key 接入模型，也可以直接使用内置演示。

## 快速开始

有 Docker Compose 的用户可以下载仓库源码，在项目目录执行以下命令。Node.js 和应用依赖会在镜像构建时自动准备。

```sh
docker compose up -d --build
```

在浏览器访问 [http://localhost:3000](http://localhost:3000)。首次进入时会打开梯度下降演示。移动端可以从左上角打开示例和历史。

- 在「模型与偏好设置」选择服务商，填写模型名称、Base URL 和所需的 API Key，再保存设置。右上角可以切换已配置的服务商。
- 想按需流式生成演示，可保持 **Prism Demo** 选中，新建对话并发送「用交互式演示解释梯度下降」。演示模式提供有限的预设回复。
- 点击「导出」可下载当前对话的 JSON，其中包含消息和附带的文件。可通过侧栏重命名、搜索和删除浏览器中的对话。

端口配置、升级和 Ollama 接入见[部署指南](docs/deployment.md)。

### 本地开发

直接运行源码需要 Node.js 22.19 或更高版本，推荐 Node.js 24 LTS。

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

## 模型接入

所有模型共享同一套 UI 协议。每个服务商可保存一份配置，模型名可替换为账号实际可用的模型。

| 服务商 | 传输协议 | 默认模型 | 可发送的媒体 |
| --- | --- | --- | --- |
| OpenAI | Chat Completions SSE | `gpt-4.1-mini` | 图片、PDF |
| DeepSeek | Chat Completions SSE | `deepseek-chat` | 文本 |
| Gemini | GenerateContent SSE | `gemini-2.5-flash` | 图片、PDF |
| Claude | Messages SSE | `claude-sonnet-4-5-20250929` | 图片、PDF |
| Kimi | Chat Completions SSE | `moonshot-v1-8k` | 文本 |
| OpenAI 兼容 API | Chat Completions SSE | 用户指定 | 文本、可选图片 |
| Ollama | 原生 Chat NDJSON | `qwen2.5` | 文本、可选图片 |

所有服务商都支持 UTF-8 文本附件。图片能力由所选模型决定，可在设置中开启或关闭。连接配置使用 API 路径前缀，例如 `https://api.openai.com/v1`，应用会拼接具体接口。测试环境未使用真实模型凭据，[测试报告](docs/testing.md)列出了实测边界。

## 生成式 UI

回复可混排 Markdown、KaTeX 公式、高亮代码、表格、引用、图片和交互组件。组件目录包括折线图、柱状图、饼图、散点图、雷达图、热力图、指标、进度、流程图、思维导图、神经网络图、树状图、关系图和时间轴。表单可以通过状态和受限表达式联动，原生工具调用与文档协议共用校验和渲染链路。

协议版本为 `1.0`。下面的声明可以放在任意助手回复的 `genui` 围栏中。

````text
```genui
{
  "version": "1.0",
  "state": {"value": 3},
  "root": {
    "type": "panel",
    "title": "平方演示",
    "children": [
      {"type": "slider", "key": "value", "label": "输入", "min": 0, "max": 10, "step": 1},
      {"type": "metric", "label": "平方", "value": {"op": "^", "args": [{"ref": "value"}, 2]}}
    ]
  }
}
```
````

当前版本支持组件内的数值动画和图表更新。可执行网页、小游戏及独立物理或机器学习实验可以在后续版本实现。

## 数据与隐私

API Key 留在打开的页面内存中，刷新后需重新填写。模型配置、主题和历史对话保存在浏览器的 IndexedDB，当前对话标识保存在 localStorage。组件交互状态留在组件内存中，重新打开对话会恢复组件初始值。

真实对话会经 Prism 服务端转发给所选模型提供商。提供商会收到当前消息和设置允许的近期消息，文件只在其所属消息首次发出时上传。API Key 只作为上游认证头使用。外部图片由用户点击后才直接从浏览器加载。详细边界见[架构与安全说明](docs/architecture.md)。

## 验证与部署

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- [架构、协议与技术调研](docs/architecture.md)
- [自托管与生产部署](docs/deployment.md)
- [验收测试报告](docs/testing.md)
- [MIT 许可证](LICENSE)与[依赖许可证说明](docs/licenses.md)
