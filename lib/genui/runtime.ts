import type { Expression, Format, Operator, Scalar, UIDocument } from "./schema";

type Resolver = (key: string) => Scalar;
type NumberOperation = (left: number, right: number) => number | boolean;
const numeric: Partial<Record<Operator, NumberOperation>> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "^": (a, b) => a ** b,
  "%": (a, b) => a % b,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  sqrt: Math.sqrt,
  log: Math.log,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
};
const unary = new Set<Operator>(["abs", "sqrt", "log", "exp", "sin", "cos", "round", "floor", "ceil"]);
const withinNumber = (value: Scalar) => typeof value !== "number" || (Number.isFinite(value) && Math.abs(value) <= 1e12);

export function createRuntime(document: UIDocument, state: Readonly<Record<string, Scalar>>) {
  const visiting = new Set<string>();
  const memo = new Map<string, Scalar>();
  let remaining = 65_000;

  function evaluate(expression: Expression, resolve: Resolver, depth = 0): Scalar {
    if (--remaining < 0 || depth > 32) return null;
    if (expression === null || typeof expression !== "object") return withinNumber(expression) ? expression : null;
    if ("ref" in expression) return resolve(expression.ref);
    const { op, args } = expression;
    const argument = (index: number) => evaluate(args[index], resolve, depth + 1);
    const first = argument(0);
    if (op === "if") return typeof first === "boolean" ? argument(first ? 1 : 2) : null;
    if (op === "not") return typeof first === "boolean" ? !first : null;
    if (op === "and" && first === false) return false;
    if (op === "or" && first === true) return true;
    const second = unary.has(op) ? 0 : argument(1);
    if (op === "and" || op === "or") return typeof first === "boolean" && typeof second === "boolean" ? second : null;
    if (op === "==") return first !== null && second !== null ? first === second : null;
    const operation = numeric[op];
    if (!operation || typeof first !== "number" || typeof second !== "number") return null;
    const result = operation(first, second);
    return withinNumber(result) ? result : null;
  }

  function resolve(key: string): Scalar {
    if (Object.hasOwn(state, key)) return state[key];
    if (memo.has(key)) return memo.get(key)!;
    if (!document.computed || !Object.hasOwn(document.computed, key) || visiting.has(key) || visiting.size > 24) return null;
    visiting.add(key);
    const result = evaluate(document.computed[key], resolve);
    visiting.delete(key);
    memo.set(key, result);
    return result;
  }

  return {
    read: resolve,
    evaluate: (expression: Expression, local?: Readonly<Record<string, Scalar>>) => evaluate(
      expression,
      (key) => local && Object.hasOwn(local, key) ? local[key] : resolve(key),
    ),
  };
}

export type Runtime = ReturnType<typeof createRuntime>;

export function changeState(
  document: UIDocument, state: Record<string, Scalar>, key: string, value: Scalar,
): Record<string, Scalar> {
  if (!document.state || !Object.hasOwn(document.state, key) || typeof value !== typeof document.state[key] ||
      value === null || !withinNumber(value) || (typeof value === "string" && value.length > 8_000)) return state;

  const queue = [document.root];
  while (queue.length) {
    const node = queue.pop()!;
    if (node.type === "panel" || node.type === "layout") queue.push(...node.children);
    if ((node.type === "slider" || node.type === "input") && node.key === key && typeof value === "number") {
      if (value < (node.min ?? -1e12) || value > (node.max ?? 1e12)) return state;
    }
    if ((node.type === "select" || node.type === "radio") && node.key === key &&
        !node.options.some((option) => option.value === value)) return state;
  }
  return state[key] === value ? state : { ...state, [key]: value };
}

export function formatValue(value: Scalar, format?: Format, locale = "zh-CN"): string {
  if (value === null) return "—";
  if (typeof value !== "number") return String(value);
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 4 };
  if (format === "integer") options.maximumFractionDigits = 0;
  if (format === "decimal") { options.minimumFractionDigits = 2; options.maximumFractionDigits = 2; }
  if (format === "percent") { options.style = "percent"; options.maximumFractionDigits = 1; }
  if (format === "currency") { options.style = "currency"; options.currency = locale === "zh-CN" ? "CNY" : "USD"; options.maximumFractionDigits = 2; }
  return new Intl.NumberFormat(locale, options).format(value);
}
