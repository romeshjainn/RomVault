import { cn } from "@/lib/utils";

export type SparklinePoint = { x: number; y: number };

type SparklineProps = { points: readonly SparklinePoint[]; selected?: number; className?: string };

const PAD = 6;

function place(points: readonly SparklinePoint[]) {
  const left = points[0].x;
  const width = points[points.length - 1].x - left || 1;
  const low = Math.min(...points.map(({ y }) => y));
  const range = Math.max(...points.map(({ y }) => y)) - low;
  return points.map(({ x, y }) => ({
    x: ((x - left) / width) * 100,
    y: range ? 100 - PAD - ((y - low) / range) * (100 - PAD * 2) : 50,
  }));
}

export function Sparkline({ points, selected, className }: SparklineProps) {
  if (points.length < 2) return null;
  const placed = place(points);
  const path = placed.map(({ x, y }, index) => (index === 0 ? `M${x} ${y}` : `H${x}V${y}`)).join("");
  const mark = selected === undefined ? undefined : placed[selected];

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={cn("block overflow-visible text-cat-bank", className)} aria-hidden>
      {mark && <path d={`M${mark.x} 0V100`} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {mark && (
        <>
          <path d={`M${mark.x} ${mark.y}h0.001`} className="stroke-card" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={`M${mark.x} ${mark.y}h0.001`} stroke="currentColor" strokeWidth="8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}
