"use client";

import { Component, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, CircleAlert, CircleCheck, Info, Play, RotateCcw } from "lucide-react";
import { z } from "zod";
import { changeState, createRuntime, formatValue, type Runtime } from "@/lib/genui/runtime";
import type { Action, ExtensionSchemas, LeafNode, Scalar, UIDocument, UINode } from "@/lib/genui/schema";
import { panelIcons } from "./brand";
import { ImageGate, Markdown } from "./markdown";
import { ChartBlock, GraphBlock } from "./visuals";

const noteSchema = z.strictObject({ text: z.string().min(1).max(300), tone: z.enum(["info", "success"]) });
const extensionRegistry = {
  "prism:note": {
    schema: noteSchema,
    render: ({ text, tone }: z.infer<typeof noteSchema>) => {
      const Icon = tone === "success" ? CircleCheck : Info;
      return <aside className={`ui-note ${tone}`}><Icon size={17} /><span>{text}</span></aside>;
    },
  },
} as const;
export const extensionSchemas: ExtensionSchemas = Object.fromEntries(
  Object.entries(extensionRegistry).map(([name, definition]) => [name, definition.schema]),
);

type RenderContext = {
  runtime: Runtime;
  set: (key: string, value: Scalar) => void;
  run: (action: Action) => void;
  dark: boolean;
  reduced: boolean;
};
const buttonIcons = { play: Play, reset: RotateCcw, arrow: ArrowRight };

function hasControls(node: UINode): boolean {
  if (node.type === "panel" || node.type === "layout") return node.children.some(hasControls);
  return ["slider", "input", "select", "radio", "checkbox", "button", "graph"].includes(node.type);
}

function Field({ node, context }: { node: Extract<LeafNode, { type: "input" }>; context: RenderContext }) {
  const [draft, setDraft] = useState<string | null>(null);
  const current = context.runtime.read(node.key);
  const numeric = node.kind === "number";
  const value = draft ?? String(current ?? "");
  return <label className="ui-field">
    <span>{node.label}</span>
    <div className="input-wrap">
      <input type={numeric ? "number" : "text"} value={value} min={node.min} max={node.max}
        step={numeric ? node.step ?? "any" : undefined} placeholder={node.placeholder} maxLength={numeric ? undefined : 1_000}
        onBlur={() => setDraft(null)} onChange={(event) => {
          const raw = event.currentTarget.value;
          if (numeric) {
            setDraft(raw);
            if (event.currentTarget.validity.valid && raw !== "") context.set(node.key, Number(raw));
          } else context.set(node.key, raw);
        }} />
      {node.unit && <span className="input-unit">{node.unit}</span>}
    </div>
  </label>;
}

function renderExtension(node: Extract<LeafNode, { type: "extension" }>) {
  if (node.name !== "prism:note") return null;
  const definition = extensionRegistry[node.name];
  const parsed = definition.schema.safeParse(node.props);
  return parsed.success ? definition.render(parsed.data) : null;
}

function NodeView({ node, context }: { node: UINode; context: RenderContext }) {
  const id = useId();
  const { runtime, set, run, dark, reduced } = context;
  switch (node.type) {
    case "panel": {
      const Icon = panelIcons[node.icon ?? "sparkles"];
      return <section className="ui-panel" aria-labelledby={id}>
        <header className="ui-panel-heading">
          <div className="ui-panel-icon"><Icon size={20} strokeWidth={1.9} /></div>
          <div className="ui-panel-title">
            <h3 id={id}>{node.title}</h3>
            {node.description && <p>{node.description}</p>}
          </div>
          {hasControls(node) && <span className="interactive-label"><i />可交互</span>}
        </header>
        <div className="ui-panel-body">
          {node.children.map((child, index) => <NodeView key={index} node={child} context={context} />)}
        </div>
      </section>;
    }
    case "layout":
      return <div className={`ui-layout ui-${node.variant}`}>
        {node.children.map((child, index) => <NodeView key={index} node={child} context={context} />)}
      </div>;
    case "text": {
      const text = formatValue(runtime.evaluate(node.content), node.format);
      return node.markdown ? <Markdown>{text}</Markdown> : <p className="ui-text">{text}</p>;
    }
    case "metric":
      return <div className={`ui-metric ${node.tone ?? "neutral"}`}>
        <span>{node.label}</span><output>{formatValue(runtime.evaluate(node.value), node.format)} {node.unit && <small>{node.unit}</small>}</output>
      </div>;
    case "progress": {
      const max = node.max ?? 100;
      const read = runtime.evaluate(node.value);
      const value = typeof read === "number" ? Math.max(0, Math.min(max, read)) : 0;
      return <div className="ui-progress">
        <div><label htmlFor={id}>{node.label}</label><output>{formatValue(value)} / {formatValue(max)}</output></div>
        <progress id={id} value={value} max={max} />
      </div>;
    }
    case "slider": {
      const current = runtime.read(node.key);
      const value = typeof current === "number" ? current : node.min;
      const width = (value - node.min) / (node.max - node.min) * 100;
      return <div className="ui-slider">
        <div className="ui-slider-title"><label htmlFor={id}>{node.label}</label><output htmlFor={id}>{formatValue(value)}</output></div>
        <input id={id} type="range" value={value} min={node.min} max={node.max} step={node.step ?? "any"}
          style={{ "--fill": `${width}%` } as CSSProperties} onChange={(event) => set(node.key, event.currentTarget.valueAsNumber)} />
        <div className="ui-slider-bounds"><span>{node.lowerLabel ?? formatValue(node.min)}</span><span>{node.upperLabel ?? formatValue(node.max)}</span></div>
      </div>;
    }
    case "input":
      return <Field node={node} context={context} />;
    case "select":
      return <label className="ui-field"><span>{node.label}</span>
        <select value={String(runtime.read(node.key) ?? "")} onChange={(event) => set(node.key, event.currentTarget.value)}>
          {node.options.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
        </select>
      </label>;
    case "radio":
      return <fieldset className="ui-radio"><legend>{node.label}</legend><div>
        {node.options.map((entry) => <label key={entry.value}>
          <input type="radio" name={id} value={entry.value} checked={runtime.read(node.key) === entry.value}
            onChange={() => set(node.key, entry.value)} /><span>{entry.label}</span>
        </label>)}
      </div></fieldset>;
    case "checkbox":
      return <label className="ui-checkbox"><input type="checkbox" checked={runtime.read(node.key) === true}
        onChange={(event) => set(node.key, event.currentTarget.checked)} /><span>{node.label}</span></label>;
    case "button": {
      const Icon = node.icon ? buttonIcons[node.icon] : undefined;
      return <button type="button" className={`ui-button ${node.variant ?? "secondary"}`} onClick={() => run(node.action)}>
        {Icon && <Icon size={15} strokeWidth={2} />}{node.label}
      </button>;
    }
    case "chart":
      return <ChartBlock node={node} runtime={runtime} dark={dark} reduced={reduced} />;
    case "graph":
      return <GraphBlock node={node} dark={dark} reduced={reduced} />;
    case "timeline":
      return <ol className="ui-timeline">{node.items.map((item, index) =>
        <li key={index}><span>{item.time}</span><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}</li>)}</ol>;
    case "image":
      return <figure className="ui-image"><ImageGate src={node.url} alt={node.alt} />
        {node.caption && <figcaption>{node.caption}</figcaption>}
      </figure>;
    case "extension":
      return renderExtension(node);
  }
}

export function UIHost({ document, dark, reduced }: { document: UIDocument; dark: boolean; reduced: boolean }) {
  const [state, setState] = useState<Record<string, Scalar>>(() => document.state ?? {});
  const timers = useRef<ReturnType<typeof setInterval> | null>(null);
  const runtime = useMemo(() => createRuntime(document, state), [document, state]);

  useEffect(() => () => { if (timers.current) clearInterval(timers.current); }, []);

  function set(key: string, value: Scalar) {
    setState((previous) => changeState(document, previous, key, value));
  }

  function run(action: Action) {
    if (timers.current) {
      clearInterval(timers.current);
      timers.current = null;
    }
    if (action.type === "reset") { setState(document.state ?? {}); return; }
    if (action.type === "set") { set(action.key, runtime.evaluate(action.value)); return; }

    const from = runtime.evaluate(action.from);
    const to = runtime.evaluate(action.to);
    if (typeof from !== "number" || typeof to !== "number") return;
    if (reduced || from === to) { set(action.key, to); return; }

    let step = 0;
    const total = Math.max(1, Math.min(120, Math.ceil(Math.abs(to - from))));
    set(action.key, from);
    timers.current = setInterval(() => {
      step++;
      set(action.key, from + (to - from) * step / total);
      if (step >= total && timers.current) {
        clearInterval(timers.current);
        timers.current = null;
      }
    }, action.interval ?? 110);
  }

  return <NodeView node={document.root} context={{ runtime, set, run, dark, reduced }} />;
}

export class UIErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p className="ui-problem"><CircleAlert size={16} />此组件渲染失败，仍可阅读对话。</p>
      : this.props.children;
  }
}
