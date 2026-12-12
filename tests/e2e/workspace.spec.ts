import { expect, test, type Locator, type Page } from "@playwright/test";
import { providerBase } from "../fixtures/ollama";

async function send(page: Page, content: string) {
  await page.getByRole("textbox", { name: "消息", exact: true }).fill(content);
  await page.getByRole("button", { name: "发送消息" }).click();
}
const examples = (page: Page) => page.getByRole("navigation", { name: "组件示例" });
const settings = (page: Page) => page.getByRole("dialog", { name: "模型与偏好设置" });

async function chooseTestModel(dialog: Locator) {
  await dialog.getByRole("button", { name: "Ollama", exact: true }).click();
  await dialog.getByLabel("Base URL").fill(providerBase);
  await dialog.getByLabel("模型名称").fill("prism-test");
}

async function connectTestModel(page: Page) {
  await page.getByRole("button", { name: "配置模型 API", exact: true }).click();
  const dialog = settings(page);
  await chooseTestModel(dialog);
  await dialog.getByRole("button", { name: "保存设置" }).click();
}

test("a new workspace requires a provider and can test the connection before sending a preserved draft", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "接入模型，开始对话" })).toBeVisible();
  await expect(page.getByRole("article", { name: "助手回复" })).toHaveCount(0);

  const question = "如果我把学习率提高，训练过程会怎样？";
  await send(page, question);
  const dialog = settings(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "测试连接" }).click();
  await expect(dialog.getByRole("alert")).toContainText("API Key");
  await chooseTestModel(dialog);
  await dialog.getByRole("button", { name: "测试连接" }).click();
  await expect(dialog.getByRole("status")).toContainText("模型 API 连接成功");
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByRole("textbox", { name: "消息", exact: true })).toHaveValue(question);
  await page.getByRole("button", { name: "发送消息" }).click();
  await expect(page.getByRole("region", { name: "梯度下降模拟器" })).toBeVisible();
  await expect(page.getByRole("article", { name: "助手回复" })).toContainText("prism-test");
});

test("gradient descent has a live learning rate, trajectory and playback", async ({ page }) => {
  await page.goto("/");
  await examples(page).getByRole("button", { name: "梯度下降", exact: true }).click();
  const panel = page.getByRole("region", { name: "梯度下降模拟器" });
  await expect(panel.getByRole("img", { name: "损失曲线与迭代轨迹" })).toBeVisible();
  const slider = panel.getByRole("slider", { name: "学习率 α" });
  await expect(slider).toHaveValue("0.18");
  await slider.press("Home");
  await expect(slider).toHaveValue("0.01");
  await expect(panel.locator(".ui-metric output")).toHaveText("10.6817");
  await panel.getByRole("button", { name: "播放迭代" }).click();
  await expect(panel.locator(".ui-metric output")).toHaveText("16");
  await expect(panel.locator(".ui-metric output")).toHaveText("10.6817");
  await panel.getByLabel("查看图表数据").click();
  await expect(panel.getByRole("table")).toBeVisible();
});

test("model comparison changes dimensions and labels illustrative data", async ({ page }) => {
  await page.goto("/");
  await examples(page).getByRole("button", { name: "AI 模型对比" }).click();
  const panel = page.getByRole("region", { name: "模型能力对比" });
  await expect(panel).toContainText("演示评分");
  await expect(panel.getByRole("img", { name: "示例能力评分" })).toBeVisible();
  await panel.getByLabel("查看图表数据").click();
  await expect(panel.getByRole("cell").first()).toHaveText("0 / 9");
  await panel.getByRole("radio", { name: "长文总结" }).check();
  await expect(panel.getByRole("cell").first()).toHaveText("0 / 7");
});

test("Transformer diagram offers a keyboard-accessible explanation for each node", async ({ page }) => {
  await page.goto("/");
  await examples(page).getByRole("button", { name: "Transformer 结构" }).click();
  const panel = page.getByRole("region", { name: "Transformer 数据流" });
  await expect(panel.getByRole("img", { name: "编码器与解码器" })).toBeVisible();
  await panel.getByLabel("查看节点").selectOption("decoder");
  await expect(panel).toContainText("交叉注意力");
});

test("compound interest recalculates as numbers change and renders math", async ({ page }) => {
  await page.goto("/");
  await examples(page).getByRole("button", { name: "复利计算器" }).click();
  const panel = page.getByRole("region", { name: "复利计算器" });
  await expect(page.locator(".katex")).toBeVisible();
  await panel.getByRole("spinbutton", { name: /本金/ }).fill("20000");
  await expect(panel.locator(".ui-metric output").first()).toHaveText(/41,578\.56/);
  await panel.getByRole("spinbutton", { name: /年利率/ }).fill("0");
  await expect(panel.locator(".ui-metric output").first()).toHaveText(/20,000\.00/);
});

test("learning checklist updates linked progress and resets", async ({ page }) => {
  await page.goto("/");
  await examples(page).getByRole("button", { name: "学习计划" }).click();
  const panel = page.getByRole("region", { name: "生成式 AI 学习计划" });
  await expect(panel.getByRole("progressbar", { name: "完成进度" })).toHaveAttribute("value", "1");
  await panel.getByRole("checkbox", { name: /练习提示词/ }).check();
  await expect(panel.getByRole("progressbar")).toHaveAttribute("value", "2");
  await panel.getByRole("button", { name: "恢复初始进度" }).click();
  await expect(panel.getByRole("progressbar")).toHaveAttribute("value", "1");
});

test("ordinary text stays plain and conversations persist, rename and export", async ({ page }) => {
  await page.goto("/");
  await connectTestModel(page);
  await send(page, "什么是过拟合？");
  await expect(page.getByRole("article", { name: "助手回复" })).toContainText("记住了训练题");
  await expect(page.locator(".ui-panel")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "停止生成" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "什么是过拟合？" })).toBeVisible();
  await expect(page.getByRole("article", { name: "助手回复" })).toContainText("验证集");
  const actions = page.getByRole("button", { name: /什么是过拟合？的操作/ });
  await actions.click();
  await page.getByRole("button", { name: "重命名" }).click();
  await page.getByLabel("对话名称").fill("模型笔记");
  await page.getByRole("button", { name: "保存名称" }).click();
  await expect(page.getByRole("heading", { name: "模型笔记" })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "导出对话" }).click()]);
  expect(download.suggestedFilename()).toBe("模型笔记.json");
});

test("invalid UI preserves surrounding text and the app can continue", async ({ page }) => {
  await page.goto("/");
  await connectTestModel(page);
  await send(page, "模拟非法输出");
  await expect(page.getByText("可阅读的前文保留在这里。")).toBeVisible();
  await expect(page.getByText("此组件的结构不完整或无效。")).toBeVisible();
  await expect(page.getByText("即使组件校验失败，后续内容也能继续显示。")).toBeVisible();
  await send(page, "什么是过拟合？");
  await expect(page.getByText(/模型过度适应训练数据/)).toBeVisible();
});

test("handles a failed request, retry and interrupted streamed content", async ({ page }) => {
  await page.goto("/");
  await connectTestModel(page);
  await send(page, "模拟请求失败");
  const errors = page.getByRole("article", { name: "助手回复" }).getByRole("alert");
  await expect(errors).toContainText("暂时无法响应");
  await page.getByRole("button", { name: "重试" }).click();
  await expect(errors).toContainText("暂时无法响应");
  await send(page, "模拟流式中断");
  await expect(page.getByText("流中断前收到的内容。")).toBeVisible();
  await expect(errors.last()).toContainText("已收到的内容已保留");
});

test("mobile navigation, dark theme and settings work without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "打开导航" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole("button", { name: "打开导航" }).click();
  await page.getByRole("button", { name: "切换深色主题" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "模型与偏好设置" }).click();
  const dialog = page.getByRole("dialog", { name: "模型与偏好设置" });
  await dialog.getByRole("button", { name: "OpenAI", exact: true }).click();
  await expect(dialog.getByLabel("Base URL")).toHaveValue("https://api.openai.com/v1");
  await dialog.getByRole("button", { name: "取消" }).click();
  await examples(page).getByRole("button", { name: "学习计划" }).click();
  await expect(page.getByRole("heading", { name: "学习计划", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("API keys are ephemeral and a text attachment can be retained and downloaded", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "模型与偏好设置" }).click();
  const dialog = page.getByRole("dialog", { name: "模型与偏好设置" });
  await dialog.getByRole("button", { name: "OpenAI", exact: true }).click();
  await dialog.getByLabel("API Key", { exact: true }).fill("example-test-key");
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await page.reload();
  await page.getByRole("button", { name: "模型与偏好设置" }).click();
  await expect(dialog.getByLabel("API Key", { exact: true })).toHaveValue("");
  await chooseTestModel(dialog);
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await page.getByRole("button", { name: "新建对话" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Sample notes"),
  });
  await send(page, "什么是过拟合？");
  const attachment = page.getByRole("button", { name: "notes.txt", exact: true });
  await expect(attachment).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), attachment.click()]);
  expect(download.suggestedFilename()).toBe("notes.txt");
  await expect(page.getByRole("article", { name: "助手回复" })).toContainText("训练数据");
});

test("stopping a live response stores a recoverable turn", async ({ page }) => {
  await page.goto("/");
  await connectTestModel(page);
  await send(page, "用交互式演示解释梯度下降");
  await page.getByRole("button", { name: "停止生成" }).click();
  await expect(page.getByText("已停止生成。")).toBeVisible();
  await expect(page.getByRole("button", { name: "重试" })).toBeVisible();
});
