import { describe, expect, test } from "vitest";
import { exampleReply, examples } from "@/lib/chat/examples";
import { fenceDocument, parseReply } from "@/lib/genui/parse";
import { changeState, createRuntime } from "@/lib/genui/runtime";
import { safeHttps } from "@/lib/genui/resources";
import { validateDocument, type UIDocument } from "@/lib/genui/schema";
import { invalidReply, plainReply } from "./fixtures/replies";

function exampleDocument(id: (typeof examples)[number]["id"]): UIDocument {
  const segment = parseReply(exampleReply(id)).find((item) => item.kind === "ui");
  if (!segment) throw new Error(`Missing UI for ${id}`);
  return segment.document;
}

describe("declarative replies", () => {
  test.each(examples.map((item) => item.id))("%s validates in the shared UI protocol", (id) => {
    expect(exampleDocument(id).version).toBe("1.0");
  });

  test("plain concepts remain Markdown", () => {
    const segments = parseReply(plainReply);
    expect(segments).toEqual([{ kind: "markdown", text: expect.stringContaining("训练数据") }]);
  });

  test("recovers beside a malformed block and after a missing closing fence", () => {
    expect(parseReply(invalidReply).map((segment) => segment.kind)).toEqual(["markdown", "error", "markdown"]);
    const truncated = fenceDocument({ version: "1.0", root: { type: "text", content: "OK" } }).split("\n```\n")[0];
    expect(parseReply(truncated, true)).toEqual([{ kind: "pending" }]);
    expect(parseReply(truncated)[0].kind).toBe("ui");
    expect(parseReply("前文\n\n```genui\n{", false).at(-1)).toMatchObject({ kind: "error", reason: "invalid" });
  });

  test("does not interpret model markers in another Markdown code fence", () => {
    const raw = "````text\n```genui\n{}\n```\n````\n";
    expect(parseReply(raw)).toEqual([{ kind: "markdown", text: raw }]);
  });

  test("rejects versions, unregistered components, prototype keys and excessive depth", () => {
    expect(validateDocument({ version: "2.0", root: { type: "text", content: "hi" } })).toEqual({ ok: false, reason: "version" });
    expect(validateDocument({ version: "1.0", root: { type: "extension", name: "other:node", props: {} } })).toMatchObject({ ok: false });
    expect(validateDocument(JSON.parse('{"version":"1.0","state":{"__proto__":1},"root":{"type":"text","content":"safe"}}')))
      .toMatchObject({ ok: false });
    let deep: unknown = { type: "text", content: "too deep" };
    for (let index = 0; index < 32; index++) deep = { type: "layout", variant: "stack", children: [deep] };
    expect(validateDocument({ version: "1.0", root: deep })).toEqual({ ok: false, reason: "size" });
  });

  test("validates the shapes for pie, radar and heatmap charts", () => {
    expect(validateDocument({ version: "1.0", root: {
      type: "chart", title: "Heatmap", kind: "heatmap", categories: ["X"], rows: ["Y"], series: [{ name: "V", values: [[0, 0, 2]] }],
    } })).toMatchObject({ ok: true });
    expect(validateDocument({ version: "1.0", root: {
      type: "chart", title: "Radar", kind: "radar", axes: [{ name: "X", max: 10 }, { name: "Y", max: 10 }, { name: "Z", max: 10 }],
      series: [{ name: "V", values: [[2, 4, 6]] }],
    } })).toMatchObject({ ok: true });
    expect(validateDocument({ version: "1.0", root: {
      type: "chart", title: "Pie", kind: "pie", series: [{ name: "V", values: [5] }],
    } })).toMatchObject({ ok: false });
  });
});

describe("safe expression and resource evaluation", () => {
  test("recomputes gradient loss and compound interest", () => {
    const gradient = exampleDocument("gradient");
    const slower = changeState(gradient, gradient.state!, "rate", 0.01);
    expect(createRuntime(gradient, slower).read("loss")).toBeGreaterThan(10);
    expect(changeState(gradient, slower, "rate", -1)).toBe(slower);

    const compound = exampleDocument("compound");
    const state = changeState(compound, compound.state!, "principal", 20_000);
    expect(createRuntime(compound, state).read("balance")).toBeCloseTo(20_000 * 1.05 ** 15);
  });

  test("checkbox changes update dependent progress", () => {
    const plan = exampleDocument("plan");
    expect(createRuntime(plan, changeState(plan, plan.state!, "prompts", true)).read("total")).toBe(2);
    expect(changeState(plan, plan.state!, "prompts", "true")).toBe(plan.state);
  });

  test("cycles, division by zero and undeclared properties resolve to null", () => {
    const runtime = createRuntime({
      version: "1.0", computed: { a: { ref: "b" }, b: { ref: "a" } },
      root: { type: "text", content: "" },
    }, {});
    expect(runtime.read("a")).toBeNull();
    expect(runtime.read("toString")).toBeNull();
    expect(runtime.evaluate({ op: "/", args: [4, 0] })).toBeNull();
    expect(runtime.evaluate({ op: "if", args: [false, { op: "/", args: [4, 0] }, 2] })).toBe(2);
  });

  test("allows public HTTPS links and rejects active URLs, userinfo and local addresses", () => {
    expect(safeHttps("https://example.com/abc")).toBe("https://example.com/abc");
    for (const url of ["javascript:alert(1)", "data:text/html,test", "https://localhost/x", "https://127.0.0.1/x", "https://a.local", "https://login@a.com"]) {
      expect(safeHttps(url)).toBe("");
    }
  });
});
