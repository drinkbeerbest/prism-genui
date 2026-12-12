import { exampleReply } from "../../lib/chat/examples";

export const plainReply = "**过拟合**是模型过度适应训练数据中的细节和噪声，以至于在新数据上表现变差。\n\n例如，模型可能记住了训练题的答案，却没有学会解题方法。验证集、正则化和更多有代表性的数据都能帮助识别或缓解过拟合。";
export const invalidReply = "可阅读的前文保留在这里。\n\n```genui\n{\"version\":\"1.0\",\"root\":{\"type\":\"script\"}}\n```\n\n即使组件校验失败，后续内容也能继续显示。";

export function testReply(prompt: string) {
  if (prompt === "模拟非法输出") return invalidReply;
  if (/学习率|梯度下降/.test(prompt)) return exampleReply("gradient");
  return plainReply;
}
