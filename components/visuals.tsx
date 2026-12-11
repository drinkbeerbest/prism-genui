"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { EChartsCoreOption } from "echarts/core";
import { Table2 } from "lucide-react";
import type { LeafNode } from "@/lib/genui/schema";
import { formatValue, type Runtime } from "@/lib/genui/runtime";

const Canvas = dynamic(() => import("./chart-canvas"), {
  ssr: false,
  loading: () => <div className="chart-placeholder" aria-label="正在加载图表" />,
});
type ChartNode = Extract<LeafNode, { type: "chart" }>;
type GraphNode = Extract<LeafNode, { type: "graph" }>;
type Point = NonNullable<ChartNode["series"][number]["values"]>[number];

const lightColors = { violet: "#7957eb", teal: "#119e91", blue: "#4385d9", amber: "#d58c32", rose: "#d7608e" };
const darkColors = { violet: "#ad96ff", teal: "#4ad2be", blue: "#77a8ff", amber: "#edb35c", rose: "#ed8bb0" };
const paletteNames = ["violet", "teal", "blue", "amber", "rose"] as const;
const systemFont = '"DM Sans Variable","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';

function sampled(series: ChartNode["series"][number], runtime: Runtime): Point[] {
  if (!series.sample) return series.values ?? [];
  const spec = series.sample;
  const start = runtime.evaluate(spec.from);
  const end = runtime.evaluate(spec.to);
  const count = runtime.evaluate(spec.count);
  if (typeof start !== "number" || typeof end !== "number" || typeof count !== "number") return [];
  const size = Math.max(1, Math.min(120, Math.floor(count)));
  return Array.from({ length: size }, (_, index) => {
    const variable = size === 1 ? start : start + (end - start) * index / (size - 1);
    const local = { [spec.variable]: variable };
    const x = runtime.evaluate(spec.x, local);
    const y = runtime.evaluate(spec.y, local);
    return typeof x === "number" && typeof y === "number" ? [x, y] : null;
  });
}

function chartTheme(dark: boolean) {
  return {
    palette: dark ? darkColors : lightColors,
    text: dark ? "#bcb3d2" : "#716985",
    strong: dark ? "#e9e2fb" : "#302842",
    grid: dark ? "#3c334e" : "#eeeaf5",
    fill: dark ? "rgba(173,150,255,.12)" : "rgba(124,88,238,.09)",
  };
}

function buildOptions(node: ChartNode, data: Point[][], dark: boolean, reduced: boolean): EChartsCoreOption {
  const theme = chartTheme(dark);
  const series = node.series.map((entry, index) => ({
    ...entry, points: data[index], color: theme.palette[entry.palette ?? paletteNames[index % paletteNames.length]],
  }));
  const axis = {
    axisLabel: { color: theme.text, fontSize: 11, hideOverlap: true },
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: theme.grid, type: "dashed" } },
    nameTextStyle: { color: theme.text, fontSize: 11 },
  };
  const category = Boolean(node.categories?.length);
  const base = {
    animation: !reduced, animationDuration: 260, color: Object.values(theme.palette),
    textStyle: { color: theme.text, fontFamily: systemFont },
    tooltip: { trigger: "item", renderMode: "richText", confine: true, textStyle: { fontSize: 12 } },
  };
  if (node.kind === "pie") {
    return { ...base, series: series.slice(0, 1).map((entry) => ({
      type: "pie", radius: ["40%", "68%"], avoidLabelOverlap: true,
      data: entry.points.filter((point) => point && typeof point === "object" && !Array.isArray(point)),
      label: { color: theme.strong }, itemStyle: { borderRadius: 4 },
    })) };
  }
  if (node.kind === "radar") {
    return { ...base, radar: { indicator: node.axes, radius: "63%", axisName: { color: theme.text },
      splitLine: { lineStyle: { color: theme.grid } }, splitArea: { show: false } },
      series: series.map((entry) => ({
        type: "radar", name: entry.name, data: entry.points.filter(Array.isArray).map((value) => ({ value, name: entry.name })),
        lineStyle: { color: entry.color }, itemStyle: { color: entry.color }, areaStyle: { opacity: 0.14 },
      })),
    };
  }
  const heatmap = node.kind === "heatmap";
  const heatValues = heatmap ? data.flat().flatMap((value) => Array.isArray(value) && value.length === 3 ? [value[2]] : []) : [];
  return {
    ...base,
    grid: { left: 47, right: 16, top: node.yLabel ? 37 : 18, bottom: heatmap ? 51 : node.xLabel ? 48 : 29 },
    xAxis: {
      ...axis, type: category || heatmap ? "category" : "value", data: node.categories, name: node.xLabel,
      min: typeof node.xMin === "number" ? node.xMin : undefined, max: node.xMax,
      nameLocation: "middle", nameGap: 30, splitLine: { show: false },
      axisLine: { show: true, lineStyle: { color: theme.grid } },
    },
    yAxis: {
      ...axis, type: heatmap ? "category" : "value", data: node.rows, min: node.yMin, max: node.yMax, name: node.yLabel,
      nameLocation: "end", nameGap: 13, nameTextStyle: { ...axis.nameTextStyle, align: "left", padding: [0, 0, 0, -32] },
    },
    ...(heatmap ? {
      visualMap: { min: Math.min(...heatValues, 0), max: Math.max(...heatValues, 1), orient: "horizontal", left: "center",
        bottom: 0, inRange: { color: [dark ? "#44366d" : "#eee8ff", theme.palette.violet] }, calculable: true },
    } : {}),
    series: series.map((entry) => {
      const points = entry.style === "points" || entry.style === "trail";
      const isLine = node.kind === "line" && entry.style !== "points";
      return {
        name: entry.name, type: entry.style === "points" ? "scatter" : node.kind, data: entry.points,
        color: entry.color,
        showSymbol: points || node.kind === "scatter", showAllSymbol: points,
        symbol: "circle", symbolSize: points ? 8 : 6,
        smooth: isLine && !points,
        lineStyle: { width: isLine && points ? 2 : 2.5, type: points ? "dotted" : "solid" },
        itemStyle: { color: heatmap ? undefined : entry.color, borderRadius: node.kind === "bar" ? [5, 5, 0, 0] : 0,
          borderColor: points ? (dark ? "#201b2c" : "#fff") : undefined, borderWidth: points ? 1.2 : undefined },
        areaStyle: entry.style === "area" ? { color: theme.fill, opacity: 1 } : undefined,
        barMaxWidth: 46, animationDurationUpdate: 110, z: points ? 5 : 2,
      };
    }),
  };
}

function pointText(point: Point) {
  if (point === null) return "—";
  if (typeof point === "number") return formatValue(point);
  if (Array.isArray(point)) return point.map((value) => formatValue(value)).join(" / ");
  return `${point.name} · ${formatValue(point.value)}`;
}

export function ChartBlock({ node, runtime, dark, reduced }: { node: ChartNode; runtime: Runtime; dark: boolean; reduced: boolean }) {
  const data = useMemo(() => node.series.map((series) => sampled(series, runtime)), [node.series, runtime]);
  const options = useMemo(() => buildOptions(node, data, dark, reduced), [node, data, dark, reduced]);
  const theme = chartTheme(dark);

  return <figure className="chart-block">
    <Canvas option={options} height={node.height ?? 272} label={node.title} />
    <div className="chart-caption">
      <div className="chart-legend" aria-label="图例">
        {node.kind !== "pie" && node.series.map((entry, index) => <span key={index}>
          <i className={entry.style === "trail" || entry.style === "points" ? "point" : ""} style={{
            background: theme.palette[entry.palette ?? paletteNames[index % paletteNames.length]],
          }} />{entry.name}</span>)}
      </div>
      <details className="chart-data">
        <summary title="查看图表数据" aria-label="查看图表数据"><Table2 size={15} /></summary>
        <div className="table-scroll">
          <table><caption>{node.title}</caption>
            <thead><tr><th scope="col">系列</th><th scope="col">数据</th></tr></thead>
            <tbody>{data.flatMap((points, index) => points.map((point, row) => (
              <tr key={`${index}-${row}`}><th scope="row">{node.series[index].name}</th>
                <td>{!Array.isArray(point) && node.categories?.[row] ? `${node.categories[row]} · ` : ""}{pointText(point)}</td>
              </tr>
            )))}</tbody>
          </table>
        </div>
      </details>
    </div>
  </figure>;
}

function graphOption(node: GraphNode, selected: string, dark: boolean, reduced: boolean): EChartsCoreOption {
  const theme = chartTheme(dark);
  const relation = node.kind === "relations";
  const levels = new Map(node.nodes.map((item) => [item.id, item.level ?? 0]));
  for (let pass = 0; pass < node.nodes.length && !relation; pass++) {
    for (const edge of node.edges) {
      const target = node.nodes.find((item) => item.id === edge.target);
      if (target?.level !== undefined) continue;
      const sourceLevel = levels.get(edge.source) ?? 0;
      levels.set(edge.target, Math.max(levels.get(edge.target) ?? 0, Math.min(12, sourceLevel + 1)));
    }
  }
  const columns = [...new Set(levels.values())].sort((a, b) => a - b);
  const rows = new Map<number, number>();
  return {
    animation: !reduced && !relation, textStyle: { fontFamily: systemFont },
    series: [{
      type: "graph", layout: relation ? "circular" : "none", left: "11%", right: "11%", top: "21%", bottom: "21%",
      edgeSymbol: ["none", relation ? "none" : "arrow"], edgeSymbolSize: 8,
      itemStyle: { borderWidth: 1.5 }, lineStyle: { color: theme.palette.violet, width: 1.6, opacity: 0.47, curveness: 0.05 },
      label: { show: true, color: theme.strong, fontSize: 12, overflow: "truncate", width: 96 },
      selectedMode: false,
      data: node.nodes.map((item) => {
        const level = levels.get(item.id) ?? 0;
        const row = rows.get(level) ?? 0;
        rows.set(level, row + 1);
        const color = theme.palette[item.tone ?? "violet"];
        return { id: item.id, name: item.label, x: columns.indexOf(level) * 220, y: row * 112,
          symbol: "roundRect", symbolSize: [node.nodes.length > 15 ? 85 : 106, 37],
          itemStyle: { color: `${color}22`, borderColor: color, borderWidth: item.id === selected ? 2.6 : 1.1 },
        };
      }),
      links: node.edges.map(({ source, target, label }) => ({ source, target,
        label: label ? { show: true, formatter: () => label, color: theme.text, fontSize: 10 } : undefined })),
      emphasis: { focus: "adjacency" },
    }],
  };
}

export function GraphBlock({ node, dark, reduced }: { node: GraphNode; dark: boolean; reduced: boolean }) {
  const [selection, select] = useState(node.nodes[0].id);
  const active = node.nodes.find((item) => item.id === selection) ?? node.nodes[0];
  const option = useMemo(() => graphOption(node, active.id, dark, reduced), [node, active.id, dark, reduced]);
  return <figure className="graph-block">
    <div className="graph-scroll"><Canvas option={option} height={node.nodes.length > 12 ? 330 : 230} label={node.title} onNode={select} /></div>
    <div className="graph-detail">
      <label><span>查看节点</span><select value={active.id} onChange={(event) => select(event.currentTarget.value)}>
        {node.nodes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      {active.detail && <p aria-live="polite">{active.detail}</p>}
    </div>
    <details className="graph-edges"><summary>查看节点关系</summary>
      <ul>{node.edges.map((edge, index) => <li key={index}>
        {node.nodes.find((item) => item.id === edge.source)?.label} → {node.nodes.find((item) => item.id === edge.target)?.label}
        {edge.label ? ` · ${edge.label}` : ""}
      </li>)}</ul>
    </details>
  </figure>;
}
