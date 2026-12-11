import { Activity, ChartNoAxesColumnIncreasing, Network, Calculator, ListChecks, ImageIcon, Sparkles } from "lucide-react";
import type { PanelNode } from "@/lib/genui/schema";

export const panelIcons = {
  activity: Activity,
  chart: ChartNoAxesColumnIncreasing,
  network: Network,
  calculator: Calculator,
  checklist: ListChecks,
  image: ImageIcon,
  sparkles: Sparkles,
} satisfies Record<NonNullable<PanelNode["icon"]>, typeof Activity>;

export function PrismGlyph({ size = 21 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3.3 3.2 18.7h17.6L12 3.3Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="m12 3.3 2.5 11.2 6.3 4.2M3.2 18.7l11.3-4.2" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round" />
  </svg>;
}
