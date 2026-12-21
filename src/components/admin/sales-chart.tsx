"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DayTotal } from "@/lib/admin/dates";
import { formatPhp } from "@/lib/money";
import { formatDay } from "./format";

// SCR-7 line chart (Recharts, dashboard only). Colors come from tokens through CSS classes.
export function SalesChart({ series }: { series: DayTotal[] }) {
  const total = series.reduce((s, d) => s + d.totalCentavos, 0);
  return (
    <figure
      role="img"
      aria-label={`Daily sales for the last ${series.length} days, ${formatPhp(total)} in total.`}
      className="h-64 w-full text-wordmark [&_.recharts-cartesian-axis-tick-value]:fill-muted [&_.recharts-cartesian-grid_line]:stroke-line"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatDay}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            fontSize={12}
          />
          <YAxis
            tickFormatter={(c: number) => `₱${Math.round(c / 100).toLocaleString("en-PH")}`}
            tickLine={false}
            axisLine={false}
            width={64}
            fontSize={12}
            allowDecimals={false}
          />
          <Tooltip
            formatter={(c) => [formatPhp(Number(c)), "Sales"]}
            labelFormatter={(d) => formatDay(String(d))}
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              color: "var(--text)",
            }}
            cursor={{ stroke: "var(--field-line)" }}
          />
          <Line
            type="monotone"
            dataKey="totalCentavos"
            stroke="currentColor"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: "currentColor" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
