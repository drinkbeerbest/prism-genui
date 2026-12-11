"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { BarChart, GraphChart, HeatmapChart, LineChart, PieChart, RadarChart, ScatterChart } from "echarts/charts";
import { GridComponent, RadarComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { init, use as registerECharts, type EChartsCoreOption, type EChartsType } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";

registerECharts([BarChart, GraphChart, HeatmapChart, LineChart, PieChart, RadarChart, ScatterChart,
  GridComponent, RadarComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

export default function ChartCanvas({ option, height, label, onNode }: {
  option: EChartsCoreOption; height: number; label: string; onNode?: (id: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  useEffect(() => {
    if (!element.current) return;
    const instance = init(element.current, undefined, { renderer: "canvas" });
    chart.current = instance;
    const watcher = new ResizeObserver(() => instance.resize());
    watcher.observe(element.current);

    return () => {
      watcher.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const instance = chart.current;
    if (!instance || !onNode) return;
    const select = (event: { dataType?: string; data?: unknown }) => {
      if (event.dataType !== "node" || !event.data || typeof event.data !== "object" ||
          !("id" in event.data) || typeof event.data.id !== "string") return;
      onNode(event.data.id);
    };
    instance.on("click", select);
    return () => { instance.off("click", select); };
  }, [onNode]);

  return <div ref={element} className="chart-canvas" style={{ "--chart-height": `${height}px` } as CSSProperties} role="img" aria-label={label} />;
}
