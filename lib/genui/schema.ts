import { z } from "zod";

export const VERSION = "1.0";
export const MAX_SPEC_CHARS = 48_000;

export const identifier = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
  .refine((key) => key !== "constructor" && key !== "prototype");
const label = z.string().min(1).max(160);
const text = z.string().max(8_000);
const number = z.number().min(-1e12).max(1e12);
const scalarSchema = z.union([number, text, z.boolean(), z.null()]);
export type Scalar = z.infer<typeof scalarSchema>;
const operators = [
  "+", "-", "*", "/", "^", "%", "min", "max", "abs", "sqrt", "log", "exp", "sin", "cos",
  "round", "floor", "ceil", "==", ">", ">=", "<", "<=", "and", "or", "not", "if",
] as const;
export type Operator = (typeof operators)[number];
export type Expression = Scalar | { ref: string } | { op: Operator; args: Expression[] };

const unary = new Set<Operator>(["abs", "sqrt", "log", "exp", "sin", "cos", "round", "floor", "ceil", "not"]);
const expression: z.ZodType<Expression> = z.lazy(() => z.union([
  scalarSchema,
  z.strictObject({ ref: identifier }),
  z.strictObject({
    op: z.enum(operators),
    args: z.array(expression).min(1).max(4),
  }).refine(({ op, args }) => args.length === (unary.has(op) ? 1 : op === "if" ? 3 : 2)),
]));

const format = z.enum(["number", "decimal", "integer", "currency", "percent"]);
export type Format = z.infer<typeof format>;

const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("set"), key: identifier, value: expression }),
  z.strictObject({ type: z.literal("reset") }),
  z.strictObject({ type: z.literal("animate"), key: identifier, from: expression, to: expression,
    interval: z.number().int().min(35).max(1_000).optional() }),
]);
export type Action = z.infer<typeof actionSchema>;

const option = z.strictObject({ label, value: z.string().min(1).max(100) });
const options = z.array(option).min(1).max(24).refine((items) => new Set(items.map((item) => item.value)).size === items.length);
const numericControl = {
  min: number,
  max: number,
  step: z.number().min(1e-8).max(1e12).optional(),
};
const chartPoint = z.union([
  number,
  z.null(),
  z.array(number).min(2).max(12),
  z.strictObject({ name: label, value: number }),
]);
const sample = z.strictObject({
  variable: identifier,
  from: expression,
  to: expression,
  count: expression,
  x: expression,
  y: expression,
});
const series = z.strictObject({
  name: label,
  palette: z.enum(["violet", "teal", "blue", "amber", "rose"]).optional(),
  style: z.enum(["line", "area", "points", "trail"]).optional(),
  values: z.array(chartPoint).max(200).optional(),
  sample: sample.optional(),
}).refine((entry) => Boolean(entry.values) !== Boolean(entry.sample), "Provide values or sample");

const leaves = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), content: expression, format: format.optional(), markdown: z.boolean().optional() }),
  z.strictObject({ type: z.literal("image"), url: z.string().max(2_048), alt: label, caption: label.optional() }),
  z.strictObject({ type: z.literal("slider"), label, key: identifier, ...numericControl,
    lowerLabel: label.optional(), upperLabel: label.optional() }),
  z.strictObject({ type: z.literal("input"), label, key: identifier,
    kind: z.enum(["text", "number"]).optional(), min: number.optional(), max: number.optional(),
    step: numericControl.step, unit: z.string().max(16).optional(), placeholder: label.optional() }),
  z.strictObject({ type: z.literal("select"), label, key: identifier, options }),
  z.strictObject({ type: z.literal("radio"), label, key: identifier, options }),
  z.strictObject({ type: z.literal("checkbox"), label, key: identifier }),
  z.strictObject({ type: z.literal("button"), label, action: actionSchema,
    icon: z.enum(["play", "reset", "arrow"]).optional(), variant: z.enum(["primary", "secondary"]).optional() }),
  z.strictObject({ type: z.literal("metric"), label, value: expression, format: format.optional(),
    unit: z.string().max(24).optional(), tone: z.enum(["neutral", "accent", "success"]).optional() }),
  z.strictObject({ type: z.literal("progress"), label, value: expression, max: z.number().positive().max(1e12).optional() }),
  z.strictObject({ type: z.literal("chart"), title: label, kind: z.enum(["line", "bar", "pie", "scatter", "radar", "heatmap"]),
    xLabel: label.optional(), yLabel: label.optional(), categories: z.array(label).max(40).optional(),
    rows: z.array(label).max(40).optional(), xMin: number.optional(), xMax: number.optional(),
    yMin: number.optional(), yMax: number.optional(), series: z.array(series).min(1).max(6),
    axes: z.array(z.strictObject({ name: label, max: z.number().positive().max(1e12) })).min(3).max(12).optional(),
    height: z.number().int().min(180).max(480).optional() }),
  z.strictObject({ type: z.literal("graph"), title: label, kind: z.enum(["flow", "mindmap", "neural", "tree", "relations"]),
    nodes: z.array(z.strictObject({
      id: identifier, label, detail: text.optional(), level: z.number().int().min(0).max(12).optional(),
      tone: z.enum(["violet", "teal", "blue", "amber", "rose"]).optional(),
    })).min(1).max(36),
    edges: z.array(z.strictObject({ source: identifier, target: identifier, label: z.string().max(60).optional() })).max(72) }),
  z.strictObject({ type: z.literal("timeline"), items: z.array(z.strictObject({
    time: label, title: label, detail: text.optional(),
  })).min(1).max(24) }),
  z.strictObject({ type: z.literal("extension"), name: z.string().regex(/^[a-z][a-z0-9-]{0,30}:[a-z][a-z0-9-]{0,30}$/),
    props: z.record(z.string(), z.unknown()) }),
]);

export type LeafNode = z.infer<typeof leaves>;
export type LayoutNode = { type: "layout"; variant: "stack" | "split" | "grid"; children: UINode[] };
export type PanelNode = {
  type: "panel";
  title: string;
  description?: string;
  icon?: "activity" | "chart" | "network" | "calculator" | "checklist" | "image" | "sparkles";
  children: UINode[];
};
export type UINode = LayoutNode | PanelNode | LeafNode;
const children: z.ZodType<UINode[]> = z.array(z.lazy(() => nodeSchema)).min(1).max(12);
const nodeSchema: z.ZodType<UINode> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("layout"), variant: z.enum(["stack", "split", "grid"]), children }),
  z.strictObject({ type: z.literal("panel"), title: label, description: label.optional(),
    icon: z.enum(["activity", "chart", "network", "calculator", "checklist", "image", "sparkles"]).optional(), children }),
  ...leaves.options,
]);

const documentSchema = z.strictObject({
  version: z.literal(VERSION),
  state: z.record(identifier, scalarSchema).optional(),
  computed: z.record(identifier, expression).optional(),
  root: nodeSchema,
});
export type UIDocument = z.infer<typeof documentSchema>;
export type ExtensionSchemas = Readonly<Record<string, z.ZodType>>;
export type Validation = { ok: true; document: UIDocument } | { ok: false; reason: "invalid" | "version" | "size" };

function withinLimits(input: unknown) {
  const queue = [{ value: input, depth: 0 }];
  const seen = new WeakSet<object>();
  for (let index = 0; index < queue.length; index++) {
    const { value, depth } = queue[index];
    if (depth > 28 || queue.length > 5_000) return false;
    if (typeof value === "string" && value.length > 8_000) return false;
    if (!value || typeof value !== "object") continue;
    if (seen.has(value)) return false;
    seen.add(value);
    const keys = Object.keys(value);
    if (keys.length > 200 || keys.some((key) => ["__proto__", "prototype", "constructor"].includes(key))) return false;
    for (const child of Object.values(value)) queue.push({ value: child, depth: depth + 1 });
  }
  return true;
}

function validChart(node: Extract<LeafNode, { type: "chart" }>) {
  if (node.kind === "pie" && node.series.length !== 1) return false;
  if (node.kind === "radar" && !node.axes) return false;
  if (node.kind === "heatmap" && (!node.categories?.length || !node.rows?.length)) return false;
  if (node.xMin !== undefined && node.xMax !== undefined && node.xMin >= node.xMax) return false;
  if (node.yMin !== undefined && node.yMax !== undefined && node.yMin >= node.yMax) return false;
  return node.series.every((entry) => {
    if (entry.sample) return node.kind === "line" || node.kind === "bar" || node.kind === "scatter";
    return entry.values?.every((point) => {
      switch (node.kind) {
        case "pie":
          return point !== null && typeof point === "object" && !Array.isArray(point) && point.value >= 0;
        case "radar":
          return Array.isArray(point) && point.length === node.axes?.length &&
            point.every((value, index) => value >= 0 && value <= (node.axes?.[index].max ?? 0));
        case "heatmap":
          return Array.isArray(point) && point.length === 3 && point.slice(0, 2).every(Number.isInteger) &&
            point[0] >= 0 && point[0] < (node.categories?.length ?? 0) && point[1] >= 0 && point[1] < (node.rows?.length ?? 0);
        case "scatter":
          return point === null || (Array.isArray(point) && point.length === 2);
        case "line":
        case "bar":
          return point === null || (typeof point === "number" && Boolean(node.categories?.length)) ||
            (Array.isArray(point) && point.length === 2);
      }
    });
  });
}

function validNodes(document: UIDocument, extensions: ExtensionSchemas) {
  const state = document.state ?? {};
  const pending: UINode[] = [document.root];
  let count = 0;
  while (pending.length) {
    const node = pending.pop()!;
    if (++count > 72) return false;
    switch (node.type) {
      case "layout":
      case "panel":
        if (node.type === "layout" && node.variant === "split" && node.children.length !== 2) return false;
        pending.push(...node.children);
        break;
      case "slider": {
        const value = state[node.key];
        if (typeof value !== "number" || node.min >= node.max || value < node.min || value > node.max) return false;
        break;
      }
      case "input": {
        const value = state[node.key];
        if (node.kind !== "number") {
          if (typeof value !== "string") return false;
          break;
        }
        if (typeof value !== "number" || value < (node.min ?? -1e12) || value > (node.max ?? 1e12)) return false;
        if (node.min !== undefined && node.max !== undefined && node.min > node.max) return false;
        break;
      }
      case "select":
      case "radio":
        if (!node.options.some((option) => option.value === state[node.key])) return false;
        break;
      case "checkbox":
        if (typeof state[node.key] !== "boolean") return false;
        break;
      case "button":
        if (node.action.type !== "reset" && !Object.hasOwn(state, node.action.key)) return false;
        if (node.action.type === "animate" && typeof state[node.action.key] !== "number") return false;
        break;
      case "chart":
        if (!validChart(node)) return false;
        break;
      case "graph": {
        const ids = new Set(node.nodes.map((item) => item.id));
        if (ids.size !== node.nodes.length || node.edges.some((edge) => !ids.has(edge.source) || !ids.has(edge.target))) return false;
        break;
      }
      case "extension":
        if (!Object.hasOwn(extensions, node.name) || !extensions[node.name].safeParse(node.props).success) return false;
        break;
    }
  }
  return true;
}

export function validateDocument(input: unknown, extensions: ExtensionSchemas = {}): Validation {
  if (!withinLimits(input)) return { ok: false, reason: "size" };
  if (input && typeof input === "object" && "version" in input && input.version !== VERSION) {
    return { ok: false, reason: "version" };
  }
  const result = documentSchema.safeParse(input);
  if (!result.success) return { ok: false, reason: "invalid" };
  const { state = {}, computed = {} } = result.data;
  if (Object.keys(state).length + Object.keys(computed).length > 48 ||
      Object.keys(computed).some((key) => Object.hasOwn(state, key)) || !validNodes(result.data, extensions)) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, document: result.data };
}
