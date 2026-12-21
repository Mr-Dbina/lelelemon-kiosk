"use client";

import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, NumberField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Toast } from "@/components/ui/alert";
import { rowClass, Table, Td, Th } from "@/components/ui/table";
import { UNITS, type InventoryRow } from "@/lib/admin/inventory";
import { parseWhole } from "@/lib/numeric";
import { ApiError, sendJson, useApi } from "./api";
import { formatDateTime, formatQty } from "./format";
import { ErrorState, PageHeader, Pager } from "./states";
import { StatusBadge } from "./status-badge";

type Movement = {
  id: string;
  createdAt: string;
  ingredient: string;
  unit: string;
  qtyDelta: number;
  reason: "sale" | "stock_in" | "adjustment" | "void";
  note: string | null;
  orderNo: number | null;
  user: string | null;
};
type Log = { movements: Movement[]; page: number; limit: number; total: number };

const REASONS = {
  sale: "Sale",
  stock_in: "Stock in",
  adjustment: "Adjustment",
  void: "Void",
} as const;
type Dialog = { row: InventoryRow; reason: "stock_in" | "adjustment" };
const REASON_OPTIONS = [
  { value: "", label: "All reasons" },
  ...Object.entries(REASONS).map(([value, label]) => ({ value, label })),
];
const UNIT_OPTIONS = UNITS.map((u) => ({ value: u, label: u }));
/** Ingredient editor: null = closed, "new" = add, a row = edit. */
type Editing = InventoryRow | "new" | null;

// SCR-8 (US-9, FLOW-4): stock table, stock in / adjust dialog, movement log.
export function Inventory({ highlight }: { highlight?: string }) {
  const inventory = useApi<InventoryRow[]>("/api/v1/admin/inventory");
  const [reason, setReason] = useState("");
  const [page, setPage] = useState(1);
  const log = useApi<Log>(`/api/v1/admin/inventory/movements?reason=${reason}&page=${page}`);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<InventoryRow | null>(null);

  useEffect(() => {
    if (highlight && inventory.data)
      document.getElementById(`ingredient-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight, inventory.data]);

  const rows = (inventory.data ?? []).filter((r) =>
    r.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const pages = log.data ? Math.max(1, Math.ceil(log.data.total / log.data.limit)) : 1;

  return (
    <>
      <PageHeader title="Inventory">
        <Button variant="primary" className="min-h-11" onClick={() => setEditing("new")}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          Add ingredient
        </Button>
      </PageHeader>

      <section aria-labelledby="stock-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="stock-heading" className="font-display text-[22px] font-semibold">
            Stock
          </h2>
          <label className="relative w-full sm:w-72">
            <span className="sr-only">Search ingredients</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ingredients"
              className={`${inputClass} pl-9`}
            />
          </label>
        </div>
        {inventory.error && <ErrorState message={inventory.error} onRetry={inventory.reload} />}
        {!inventory.data ? (
          !inventory.error && <Skeleton className="h-96 w-full" />
        ) : inventory.data.length === 0 ? (
          <p className="text-sm text-text-2">No ingredients yet.</p>
        ) : (
          <Table label="Ingredient stock">
            <thead>
              <tr>
                <Th>Ingredient</Th>
                <Th className="text-right">Stock</Th>
                <Th>Unit</Th>
                <Th>Status</Th>
                <Th className="text-right">Threshold</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  id={`ingredient-${r.id}`}
                  className={r.id === highlight ? "bg-option-hover" : rowClass}
                >
                  <Td className="min-w-40 font-medium">{r.name}</Td>
                  <Td
                    className={`text-right tabular-nums ${r.stock < 0 ? "font-semibold text-low" : ""}`}
                  >
                    {formatQty(r.stock)}
                  </Td>
                  <Td className="text-text-2">{r.unit}</Td>
                  <Td>
                    <StatusBadge status={r.status} />
                  </Td>
                  <Td className="text-right tabular-nums text-text-2">{formatQty(r.threshold)}</Td>
                  <Td>
                    <div className="flex justify-end gap-2">
                      <Button
                        className="min-h-11 whitespace-nowrap"
                        onClick={() => setDialog({ row: r, reason: "stock_in" })}
                      >
                        Stock in
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-h-11"
                        onClick={() => setDialog({ row: r, reason: "adjustment" })}
                      >
                        Adjust
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-h-11 min-w-11 px-2"
                        aria-label={`Edit ${r.name}`}
                        title="Edit"
                        onClick={() => setEditing(r)}
                      >
                        <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-h-11 min-w-11 px-2 text-low"
                        aria-label={`Delete ${r.name}`}
                        title="Delete"
                        onClick={() => setDeleting(r)}
                      >
                        <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <Td colSpan={6} className="text-text-2">
                    No ingredient matches “{search}”.
                  </Td>
                </tr>
              )}
            </tbody>
          </Table>
        )}
      </section>

      <section aria-labelledby="log-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="log-heading" className="font-display text-[22px] font-semibold">
            Movement log
          </h2>
          <Select
            label="Reason"
            value={reason}
            options={REASON_OPTIONS}
            onChange={(v) => {
              setReason(v);
              setPage(1);
            }}
            className="w-full sm:w-56"
          />
        </div>
        {log.error && <ErrorState message={log.error} onRetry={log.reload} />}
        {!log.data ? (
          !log.error && <Skeleton className="h-64 w-full" />
        ) : log.data.movements.length === 0 ? (
          <p className="text-sm text-text-2">No stock movements yet.</p>
        ) : (
          <>
            <Table label="Stock movements">
              <thead>
                <tr>
                  <Th>Time</Th>
                  <Th>Ingredient</Th>
                  <Th className="text-right">Change</Th>
                  <Th>Reason</Th>
                  <Th>Note</Th>
                  <Th>By</Th>
                </tr>
              </thead>
              <tbody>
                {log.data.movements.map((m) => (
                  <tr key={m.id} className={rowClass}>
                    <Td className="whitespace-nowrap tabular-nums">
                      {formatDateTime(m.createdAt)}
                    </Td>
                    <Td className="min-w-36">{m.ingredient}</Td>
                    <Td
                      className={`whitespace-nowrap text-right font-semibold tabular-nums ${m.qtyDelta < 0 ? "text-low" : "text-high"}`}
                    >
                      {m.qtyDelta > 0 ? "+" : "−"}
                      {formatQty(Math.abs(m.qtyDelta))} {m.unit}
                    </Td>
                    <Td className="whitespace-nowrap">{REASONS[m.reason]}</Td>
                    <Td className="min-w-40 text-text-2">{m.note ?? "—"}</Td>
                    <Td className="whitespace-nowrap text-text-2">
                      {m.user ?? (m.orderNo !== null ? `Kiosk, order #${m.orderNo}` : "—")}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={page} pages={pages} onPage={setPage} />
          </>
        )}
      </section>

      <MovementDialog
        dialog={dialog}
        onClose={() => setDialog(null)}
        onSaved={() => {
          setDialog(null);
          setToast("Stock updated");
          inventory.reload();
          log.reload();
        }}
      />
      <IngredientDialog
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={(message) => {
          setEditing(null);
          setToast(message);
          inventory.reload();
          log.reload();
        }}
      />
      <DeleteIngredientDialog
        row={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setToast(`${deleting?.name} deleted`);
          setDeleting(null);
          inventory.reload();
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function MovementDialog({
  dialog,
  onClose,
  onSaved,
}: {
  dialog: Dialog | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const stockIn = dialog?.reason === "stock_in";

  useEffect(() => {
    setAmount("");
    setNote("");
    setError(undefined);
  }, [dialog]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!dialog) return;
    const qty = parseWhole(amount);
    if (qty === null || qty === 0) return setError("Enter an amount other than 0.");
    if (stockIn && qty < 0) return setError("Stock in must be more than 0.");
    setPending(true);
    try {
      await sendJson("/api/v1/admin/inventory/movements", "POST", {
        ingredientId: dialog.row.id,
        qtyDelta: qty,
        reason: dialog.reason,
        note,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? (err.details[0]?.message ?? err.message) : String(err));
    }
    setPending(false);
  }

  return (
    <Sheet
      open={dialog !== null}
      onClose={onClose}
      placement="center"
      title={dialog ? `${stockIn ? "Stock in" : "Adjust"}: ${dialog.row.name}` : ""}
    >
      {dialog && (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <p className="text-sm text-text-2">
            Now: <span className="tabular-nums">{formatQty(dialog.row.stock)}</span>{" "}
            {dialog.row.unit}
          </p>
          <NumberField
            label={stockIn ? "Amount received" : "Change"}
            negative={!stockIn}
            value={amount}
            onValueChange={setAmount}
            suffix={dialog.row.unit}
            error={error}
            hint={stockIn ? undefined : "Use a minus sign to remove stock, e.g. -250."}
            autoFocus
          />
          <Field
            label="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="min-h-11" loading={pending}>
              {stockIn ? "Save stock in" : "Save adjustment"}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

const errorText = (err: unknown) =>
  err instanceof ApiError ? (err.details[0]?.message ?? err.message) : String(err);

function IngredientDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isNew = editing === "new";
  const row = editing === "new" ? null : editing;
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [threshold, setThreshold] = useState("");
  const [stock, setStock] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setName(row?.name ?? "");
    setUnit(row?.unit ?? "");
    setThreshold(row ? String(row.threshold) : "");
    setStock("");
    setErrors({});
  }, [editing, row]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const lowThreshold = parseWhole(threshold);
    const initialStock = stock.trim() ? parseWhole(stock) : 0;
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = "Enter a name.";
    if (!unit) found.unit = "Pick a unit.";
    if (lowThreshold === null) found.lowThreshold = "Enter a whole number, 0 or more.";
    if (initialStock === null) found.initialStock = "Enter a whole number, 0 or more.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      const body = { name, unit, lowThreshold };
      if (isNew) await sendJson("/api/v1/admin/inventory", "POST", { ...body, initialStock });
      else await sendJson(`/api/v1/admin/inventory/${row!.id}`, "PATCH", body);
      onSaved(isNew ? `${name.trim()} added` : `${name.trim()} updated`);
    } catch (err) {
      const fields = err instanceof ApiError ? err.details : [];
      setErrors(
        fields.length > 0
          ? Object.fromEntries(fields.map((f) => [f.field, f.message]))
          : { form: errorText(err) },
      );
    }
    setPending(false);
  }

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      placement="center"
      title={isNew ? "Add ingredient" : `Edit ${row?.name ?? ""}`}
    >
      {editing && (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            error={errors.name}
            autoFocus
          />
          <Select
            label="Unit"
            value={unit}
            options={UNIT_OPTIONS}
            onChange={setUnit}
            placeholder="Pick a unit"
            error={errors.unit}
          />
          <NumberField
            label="Low-stock threshold"
            value={threshold}
            onValueChange={setThreshold}
            suffix={unit || undefined}
            hint="Shown as Low at or below this amount."
            error={errors.lowThreshold}
          />
          {isNew && (
            <NumberField
              label="Opening stock (optional)"
              value={stock}
              onValueChange={setStock}
              suffix={unit || undefined}
              hint="Recorded as a stock in. Leave empty for 0."
              error={errors.initialStock}
            />
          )}
          {errors.form && (
            <p role="alert" className="text-sm text-low">
              {errors.form}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="min-h-11" loading={pending}>
              {isNew ? "Add ingredient" : "Save changes"}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function DeleteIngredientDialog({
  row,
  onClose,
  onDeleted,
}: {
  row: InventoryRow | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  useEffect(() => setError(undefined), [row]);

  async function remove() {
    if (!row) return;
    setPending(true);
    try {
      await sendJson(`/api/v1/admin/inventory/${row.id}`, "DELETE", {});
      onDeleted();
    } catch (err) {
      setError(errorText(err));
    }
    setPending(false);
  }

  return (
    <Sheet
      open={row !== null}
      onClose={onClose}
      placement="center"
      dismissible={false}
      title="Delete ingredient"
    >
      {row && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            Delete {row.name}? Ingredients used in a recipe, by an add-on, or with stock history are
            kept and can&rsquo;t be deleted.
          </p>
          {error && (
            <p role="alert" className="text-sm text-low">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose} disabled={pending}>
              {error ? "Close" : "Cancel"}
            </Button>
            {!error && (
              <Button variant="destructive" className="min-h-11" loading={pending} onClick={remove}>
                Delete ingredient
              </Button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
