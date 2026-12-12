# Prism

Prism 是一个开源的多模型 AI 对话工作台。接入自己的模型 API 后，可以进行流式对话。模型可以按内容需要在 Markdown 回复中加入可操作的图表、结构图、表单和模拟器。

## 快速开始

有 Docker Compose 的用户可以下载仓库源码，在项目目录执行以下命令。Node.js 和应用依赖会在镜像构建时自动准备。

```sh
docker compose up -d --build
```

在浏览器访问 [http://localhost:3000](http://localhost:3000)，点击「配置模型 API」。

1. 选择服务商，填写模型名称、Base URL 和所需的 API Key。对于本机 Ollama，填入已拉取的模型名和服务地址。
2. 点击「测试连接」。Prism 通过只读的模型列表请求检查服务地址和凭据。部分兼容服务需要发送消息才能进一步验证。
3. 保存设置后直接提问。右上角可以切换已配置的服务商，侧栏可搜索、重命名和删除历史，顶部「导出」可将当前对话保存为 JSON。

「组件示例」可以单独查看滑块、图表和计算器的预设内容。端口配置、升级和 Ollama 接入见[部署指南](docs/deployment.md)。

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

所有服务商都支持 UTF-8 文本附件。图片能力由所选模型决定，可在设置中开启或关闭。连接配置使用 API 路径前缀，例如 `https://api.openai.com/v1`，应用会拼接具体接口。真实模型验证和模拟接口覆盖见[测试报告](docs/testing.md)。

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
