import { fenceDocument } from "@/lib/genui/parse";
import type { Expression, Operator, UIDocument } from "@/lib/genui/schema";
import { ChatError, type StreamEvent } from "./messages";

const ref = (key: string): Expression => ({ ref: key });
const op = (operator: Operator, ...args: Expression[]): Expression => ({ op: operator, args });

export const examples = [
  { id: "gradient", title: "梯度下降", prompt: "用交互式演示解释梯度下降，我想试试不同的学习率。", description: "调节学习率，观察损失如何收敛", icon: "activity" },
  { id: "models", title: "AI 模型对比", prompt: "对比几个常见 AI 模型的能力，用图表展示。", description: "用图表比较各模型的能力与取舍", icon: "chart" },
  { id: "transformer", title: "Transformer 结构", prompt: "用结构图解释 Transformer 的编码器与解码器。", description: "探索编码器与解码器之间的数据流", icon: "network" },
  { id: "compound", title: "复利计算器", prompt: "制作一个可以实时调整本金、年利率和年限的复利计算器。", description: "调整本金和利率，实时查看结果", icon: "calculator" },
  { id: "plan", title: "学习计划", prompt: "做一份可勾选的生成式 AI 学习计划。", description: "勾选任务，追踪你的学习进度", icon: "checklist" },
] as const;
export type Example = (typeof examples)[number];
export type ExampleId = Example["id"];

const trajectory = op("*", ref("start"), op("^", op("-", 1, op("*", 2, ref("rate"))), ref("iteration")));

const gradient: UIDocument = {
  version: "1.0",
  state: { rate: 0.18, start: 4, step: 10 },
  computed: { loss: op("^", op("*", ref("start"), op("^", op("-", 1, op("*", 2, ref("rate"))), ref("step"))), 2) },
  root: {
    type: "panel", title: "梯度下降模拟器", description: "观察参数如何沿着损失曲线向最低点移动。", icon: "activity",
    children: [{ type: "layout", variant: "split", children: [
      { type: "chart", title: "损失曲线与迭代轨迹", kind: "line", xLabel: "参数 x", yLabel: "损失 f(x)",
        xMin: -4.5, xMax: 4.5, yMin: 0, yMax: 22, height: 268,
        series: [
          { name: "损失函数", palette: "violet", style: "area",
            sample: { variable: "x", from: -4.5, to: 4.5, count: 81, x: ref("x"), y: op("^", ref("x"), 2) } },
          { name: "迭代轨迹", palette: "teal", style: "trail", sample: {
            variable: "iteration", from: 0, to: ref("step"), count: op("+", ref("step"), 1), x: trajectory, y: op("^", trajectory, 2),
          } },
        ] },
      { type: "layout", variant: "stack", children: [
        { type: "slider", label: "学习率 α", key: "rate", min: 0.01, max: 1.2, step: 0.01, lowerLabel: "小步", upperLabel: "大步" },
        { type: "slider", label: "起始参数 x", key: "start", min: -4, max: 4, step: 0.1 },
        { type: "metric", label: "当前损失", value: ref("loss"), format: "number", tone: "accent" },
        { type: "button", label: "播放迭代", icon: "play",
          action: { type: "animate", key: "step", from: 0, to: 10, interval: 190 } },
      ] },
    ] }],
  },
};

const models: UIDocument = {
  version: "1.0",
  state: { view: "coding" },
  root: { type: "panel", title: "模型能力对比", description: "演示评分，满分 10。样本值用于说明交互，不能用于选型。", icon: "chart",
    children: [
      { type: "radio", label: "比较维度", key: "view", options: [
        { label: "代码生成", value: "coding" }, { label: "长文总结", value: "reading" },
      ] },
      { type: "chart", title: "示例能力评分", kind: "bar", yMin: 0, yMax: 10, categories: ["OpenAI", "Claude", "Gemini", "DeepSeek", "Kimi"],
        series: [{ name: "示例分数", palette: "violet", sample: { variable: "i", from: 0, to: 4, count: 5,
          x: ref("i"), y: op("if", op("==", ref("view"), "coding"),
            op("-", 9, op("*", ref("i"), 0.46)), op("+", 7, op("*", ref("i"), 0.53))) } }],
      },
    ] },
};

const transformer: UIDocument = {
  version: "1.0",
  root: { type: "panel", title: "Transformer 数据流", description: "选择节点，查看它如何处理输入。", icon: "network",
    children: [{ type: "graph", title: "编码器与解码器", kind: "flow",
      nodes: [
        { id: "source", label: "输入词元", level: 0, tone: "blue", detail: "词元会映射成向量并加入位置信息。" },
        { id: "target", label: "已生成词元", level: 0, tone: "teal", detail: "训练时目标序列右移。推理时输入此前生成的词元。" },
        { id: "encoder", label: "编码器", level: 1, tone: "violet", detail: "自注意力根据输入上下文更新表示，前馈层进一步变换每个位置的向量。" },
        { id: "mask", label: "掩码自注意力", level: 1, tone: "teal", detail: "因果掩码让当前位置只能关注自己与前面的词元。" },
        { id: "decoder", label: "解码器", level: 2, tone: "violet", detail: "交叉注意力用解码器状态作为查询，用编码器输出作为键和值。" },
        { id: "output", label: "下一个词元", level: 3, tone: "blue", detail: "线性层和 softmax 计算词表上各候选词元的概率。" },
      ],
      edges: [
        { source: "source", target: "encoder" }, { source: "target", target: "mask" },
        { source: "encoder", target: "decoder" }, { source: "mask", target: "decoder" },
        { source: "decoder", target: "output" },
      ] }],
  },
};

const future = (years: Expression) => op("*", ref("principal"), op("^", op("+", 1, op("/", ref("rate"), 100)), years));
const compound: UIDocument = {
  version: "1.0", state: { principal: 10000, rate: 5, years: 15 },
  computed: { balance: future(ref("years")), interest: op("-", ref("balance"), ref("principal")) },
  root: { type: "panel", title: "复利计算器", description: "按年复利，假设利率固定且期间没有追加和提款。", icon: "calculator",
    children: [
      { type: "layout", variant: "grid", children: [
        { type: "input", label: "本金", key: "principal", kind: "number", min: 0, max: 1_000_000, step: 100, unit: "元" },
        { type: "input", label: "年利率", key: "rate", kind: "number", min: 0, max: 25, step: 0.1, unit: "%" },
        { type: "input", label: "投资年限", key: "years", kind: "number", min: 1, max: 50, step: 1, unit: "年" },
      ] },
      { type: "layout", variant: "grid", children: [
        { type: "metric", label: "到期余额", value: ref("balance"), format: "currency", tone: "accent" },
        { type: "metric", label: "累计收益", value: ref("interest"), format: "currency", tone: "success" },
      ] },
      { type: "chart", title: "余额增长趋势", kind: "line", xLabel: "年", yLabel: "余额（元）", height: 220,
        series: [{ name: "期末余额", style: "area", sample: {
          variable: "year", from: 0, to: ref("years"), count: op("+", ref("years"), 1), x: ref("year"), y: future(ref("year")),
        } }],
      },
    ],
  },
};

const checked = (name: string) => op("if", ref(name), 1, 0);
const plan: UIDocument = {
  version: "1.0", state: { basics: true, prompts: false, protocol: false, build: false },
  computed: { total: op("+", op("+", checked("basics"), checked("prompts")), op("+", checked("protocol"), checked("build"))) },
  root: { type: "panel", title: "生成式 AI 学习计划", description: "每完成一项就勾选它，进度会随之更新。", icon: "checklist",
    children: [
      { type: "progress", label: "完成进度", value: ref("total"), max: 4 },
      { type: "checkbox", label: "理解大语言模型的输入、输出与上下文", key: "basics" },
      { type: "checkbox", label: "练习提示词与结构化输出", key: "prompts" },
      { type: "checkbox", label: "了解生成式 UI 协议和组件目录", key: "protocol" },
      { type: "checkbox", label: "完成一个带交互组件的对话原型", key: "build" },
      { type: "button", label: "恢复初始进度", icon: "reset", action: { type: "reset" } },
    ],
  },
};

const documents: Record<ExampleId, UIDocument> = { gradient, models, transformer, compound, plan };
const introductions: Record<ExampleId, string> = {
  gradient: "梯度下降就像沿着山坡往谷底走。每一步都朝着损失下降最快的方向移动，**学习率**决定这一步走多远。",
  models: "选模型时，可以把 **任务质量、延迟、成本和上下文** 分开比较。下面的分数是示意数据，便于体验切换维度。",
  transformer: "原始 Transformer 由 **编码器和解码器** 组成。编码器理解整个输入，解码器结合输入和已经生成的内容逐个预测词元。",
  compound: "复利会把本期收益计入下一期本金。每年计息一次时，公式为 $A=P(1+r)^t$。改动下面的参数，结果会即时更新。",
  plan: "可以用四个从概念到实践的任务逐步上手。勾选已完成的项目，看看接下来从哪一步开始。",
};

export function exampleReply(id: ExampleId) {
  return introductions[id] + fenceDocument(documents[id]);
}

export function demoReply(prompt: string) {
  const lower = prompt.toLowerCase();
  if (/非法|不完整|invalid.genui/i.test(prompt)) {
    return "可阅读的前文保留在这里。\n\n```genui\n{\"version\":\"1.0\",\"root\":{\"type\":\"script\"}}\n```\n\n即使组件校验失败，后续内容也能继续显示。";
  }
  if (/梯度|gradient/i.test(prompt)) return exampleReply("gradient");
  if (/对比|比较|compare|model comparison/i.test(prompt)) return exampleReply("models");
  if (/transformer|编码器|decoder/i.test(prompt)) return exampleReply("transformer");
  if (/复利|compound/i.test(prompt)) return exampleReply("compound");
  if (/学习计划|清单|study plan|checklist/i.test(prompt)) return exampleReply("plan");
  if (/过拟合|overfitting/.test(lower)) {
    return "**过拟合**是模型过度适应训练数据中的细节和噪声，以至于在新数据上表现变差。\n\n例如，模型可能记住了训练题的答案，却没有学会解题方法。验证集、正则化和更多有代表性的数据都能帮助识别或缓解过拟合。";
  }
  return "你正在使用 **Prism Demo**。可以打开左侧示例体验交互组件，或在模型设置里接入你自己的模型进行自由对话。";
}

export async function* streamDemo(prompt: string, signal: AbortSignal): AsyncGenerator<StreamEvent> {
  if (/模拟请求失败|mock api failure/i.test(prompt)) throw new ChatError("upstream");
  if (/模拟流式中断|mock stream interrupt/i.test(prompt)) {
    yield { type: "delta", text: "流中断前收到的内容。\n\n" };
    throw new ChatError("interrupted");
  }
  const content = demoReply(prompt);
  for (const chunk of content.match(/[\s\S]{1,105}/gu) ?? []) {
    signal.throwIfAborted();
    await new Promise<void>((resolve) => setTimeout(resolve, 24));
    yield { type: "delta", text: chunk };
  }
  yield { type: "done" };
}
