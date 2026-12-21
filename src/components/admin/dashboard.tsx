"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Dashboard as Data, Range } from "@/lib/admin/reporting";
import { formatPhp } from "@/lib/money";
import { useApi } from "./api";
import { formatDateTime, formatQty } from "./format";
import { SalesChart } from "./sales-chart";
import { ErrorState, PageHeader } from "./states";
import { StatusBadge } from "./status-badge";

const STALE_MS = 12 * 60 * 60 * 1000;
const EMPTY = "No sales recorded yet. Sales appear after the kiosk syncs.";

// SCR-7 (US-7, US-8). Every figure comes from API-5.
export function Dashboard() {
  const [range, setRange] = useState<Range>("7d");
  const { data, error, loading, reload } = useApi<Data>(`/api/v1/admin/dashboard?range=${range}`);
  const stale = data?.lastSyncedAt && Date.now() - Date.parse(data.lastSyncedAt) > STALE_MS;
  const hasSales = data?.series.some((d) => d.totalCentavos > 0);

  return (
    <>
      <PageHeader title="Dashboard">
        <div
          role="group"
          aria-label="Chart range"
          className="flex rounded border border-field-line p-1"
        >
          {(["7d", "30d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`min-h-10 min-w-16 rounded px-3 text-sm font-semibold ${
                range === r ? "bg-brand text-on-brand" : "text-text hover:bg-raised"
              }`}
            >
              {r === "7d" ? "7 days" : "30 days"}
            </button>
          ))}
        </div>
      </PageHeader>

      {error && <ErrorState message={error} onRetry={reload} />}
      {stale && (
        <Banner className="text-sm">
          The kiosk has not synced for over 12 hours. Recent sales may be missing.
        </Banner>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Sales today", data && formatPhp(data.salesTodayCentavos)],
          ["Orders today", data && data.ordersToday.toLocaleString("en-PH")],
          ["Average order", data && formatPhp(data.avgOrderCentavos)],
        ].map(([label, value]) => (
          <Card key={label} className="flex flex-col gap-1 p-5">
            <h2 className="text-sm font-semibold text-text-2">{label}</h2>
            {value ? (
              <p className="text-[28px] font-bold tabular-nums text-text">{value}</p>
            ) : (
              <Skeleton className="h-9 w-32" />
            )}
          </Card>
        ))}
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="font-display text-[22px] font-semibold">
          Sales, last {range === "7d" ? "7" : "30"} days
        </h2>
        {!data ? (
          <Skeleton className="h-64 w-full" />
        ) : hasSales ? (
          <SalesChart series={data.series} />
        ) : (
          <p className="flex h-40 items-center justify-center text-sm text-text-2">{EMPTY}</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-display text-[22px] font-semibold">Top 5 drinks</h2>
          {!data ? (
            <Skeleton className="h-40 w-full" />
          ) : data.topDrinks.length === 0 ? (
            <p className="text-sm text-text-2">{EMPTY}</p>
          ) : (
            <ol className="flex flex-col">
              {data.topDrinks.map((d, i) => (
                <li
                  key={`${d.name}-${d.size}`}
                  className="flex items-center gap-3 border-b border-line py-2 last:border-0"
                >
                  <span className="w-5 text-sm tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm" title={d.name}>
                    {d.name}{" "}
                    <span className="text-text-2">{d.size === "M" ? "Medium" : "Large"}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{d.qty} sold</span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[22px] font-semibold">Restock list</h2>
            <Link
              href="/admin/inventory"
              className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-text underline-offset-4 hover:underline"
            >
              Inventory
            </Link>
          </div>
          {!data ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <ul className="flex flex-col">
              {data.restockTop.map((r) => (
                <li key={r.ingredientId}>
                  <Link
                    href={`/admin/inventory?highlight=${r.ingredientId}`}
                    className="flex min-h-11 items-center gap-3 rounded border-b border-line px-1 py-2 hover:bg-raised"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="block text-xs tabular-nums text-text-2">
                        {formatQty(r.stock)} {r.unit} left ·{" "}
                        {r.status === "out"
                          ? "restock now"
                          : r.daysRemaining === null
                            ? "no recent sales"
                            : `${r.daysRemaining} days left`}
                      </span>
                    </span>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="text-sm text-text-2">
        Last kiosk sync:{" "}
        {loading && !data ? "…" : data?.lastSyncedAt ? formatDateTime(data.lastSyncedAt) : "never"}
      </p>
    </>
  );
}
