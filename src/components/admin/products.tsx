"use client";

import { CupSoda, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Toast } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, inputClass, NumberField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { rowClass, Table, Td, Th } from "@/components/ui/table";
import { formatPhp, parsePesos } from "@/lib/money";
import { parseDecimal, sanitizeNumber } from "@/lib/numeric";
import { api, ApiError, sendJson, useApi } from "./api";
import { formatQty } from "./format";
import { pickError, shrinkImage, toDataUrl } from "./product-image";
import { ErrorState, PageHeader } from "./states";

type Size = "M" | "L";
type RecipeLine = { ingredientId: string; name: string; unit: string; qty: number };
type Product = {
  id: string;
  name: string;
  seriesId: string;
  series: string;
  isActive: boolean;
  hasOrders: boolean;
  /** Data URL, or null when no photo is set. */
  image: string | null;
  sizes: { size: Size; priceCentavos: number; servingsLeft: number; recipe: RecipeLine[] }[];
};
type Data = {
  series: { id: string; name: string }[];
  ingredients: { id: string; name: string; unit: string }[];
  products: Product[];
};

const SIZES: Size[] = ["M", "L"];
const SIZE_NAME = { M: "Medium", L: "Large" };
const toPesos = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

// Products (name, series, sizes, prices, recipe). Recipes drive kiosk availability and stock
// deduction on sale; saving bumps the catalog version so the kiosk picks it up on its next sync.
export function Products() {
  const { data, error, reload } = useApi<Data>("/api/v1/admin/products");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Products">
        <Button
          variant="primary"
          className="min-h-11"
          disabled={!data}
          onClick={() => setEditing("new")}
        >
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          Add product
        </Button>
      </PageHeader>
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data ? (
        !error && <Skeleton className="h-96 w-full" />
      ) : data.products.length === 0 ? (
        <p className="text-sm text-text-2">No products yet.</p>
      ) : (
        <Table label="Products">
          <thead>
            <tr>
              <Th>Product</Th>
              <Th>Series</Th>
              <Th>Sizes and prices</Th>
              <Th>How it&rsquo;s made</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id} className={`${rowClass} ${p.isActive ? "" : "text-text-2"}`}>
                <Td className="min-w-48 font-medium">
                  <span className="flex items-center gap-3">
                    <ProductImage src={p.image} className="size-10 rounded-lg" />
                    {p.name}
                  </span>
                </Td>
                <Td className="whitespace-nowrap text-text-2">{p.series}</Td>
                <Td className="whitespace-nowrap tabular-nums">
                  {p.sizes.length === 0
                    ? "—"
                    : p.sizes.map((s) => (
                        <div key={s.size}>
                          {SIZE_NAME[s.size]} {formatPhp(s.priceCentavos)}
                        </div>
                      ))}
                </Td>
                <Td className="min-w-64 text-text-2">
                  {p.sizes.map((s) => (
                    <p key={s.size}>
                      <span className="font-medium text-text">{s.size}:</span>{" "}
                      {s.recipe.map((r) => `${formatQty(r.qty)} ${r.unit} ${r.name}`).join(" · ")}
                    </p>
                  ))}
                </Td>
                <Td className="whitespace-nowrap">
                  <ProductStatus product={p} />
                </Td>
                <Td>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      className="min-h-11 min-w-11 px-2"
                      aria-label={`Edit ${p.name}`}
                      title="Edit"
                      onClick={() => setEditing(p)}
                    >
                      <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-11 min-w-11 px-2 text-low"
                      aria-label={`Delete ${p.name}`}
                      title="Delete"
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {data && (
        <ProductDialog
          data={data}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setToast(message);
            reload();
          }}
        />
      )}
      <DeleteProductDialog
        product={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(archived) => {
          setToast(`${deleting?.name} ${archived ? "archived" : "deleted"}`);
          setDeleting(null);
          reload();
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

/** Product photo with the kiosk's cup placeholder when none is set. */
function ProductImage({ src, className }: { src: string | null; className: string }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-pastel-1 text-text-2 ring-1 ring-line ${className}`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing to optimise
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <CupSoda className="size-1/2" strokeWidth={1.5} />
      )}
    </span>
  );
}

function ProductStatus({ product }: { product: Product }) {
  if (!product.isActive || product.sizes.length === 0) return <Badge>Hidden</Badge>;
  const left = Math.max(...product.sizes.map((s) => s.servingsLeft));
  return left > 0 ? (
    <Badge tone="high">Available · {left} left</Badge>
  ) : (
    <Badge tone="low">Out of stock</Badge>
  );
}

type Line = { key: number; ingredientId: string; qty: string };
type SizeDraft = { on: boolean; price: string; lines: Line[] };
type Draft = { name: string; seriesId: string; isActive: boolean; sizes: Record<Size, SizeDraft> };

let nextKey = 1;
const line = (ingredientId = "", qty = ""): Line => ({ key: nextKey++, ingredientId, qty });

function toDraft(p: Product | null): Draft {
  const size = (s: Size): SizeDraft => {
    const v = p?.sizes.find((x) => x.size === s);
    return v
      ? {
          on: true,
          price: toPesos(v.priceCentavos),
          lines: v.recipe.map((r) => line(r.ingredientId, String(r.qty))),
        }
      : { on: !p, price: "", lines: [line()] };
  };
  return {
    name: p?.name ?? "",
    seriesId: p?.seriesId ?? "",
    isActive: p?.isActive ?? true,
    sizes: { M: size("M"), L: size("L") },
  };
}

function ProductDialog({
  data,
  editing,
  onClose,
  onSaved,
}: {
  data: Data;
  editing: Product | "new" | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const product = editing === "new" ? null : editing;
  const [draft, setDraft] = useState<Draft>(() => toDraft(null));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  // Photo: shown preview, a new resized file to upload, or a removal of the saved one.
  const [image, setImage] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(toDraft(product));
    setErrors({});
    setImage(product?.image ?? null);
    setImageFile(null);
    setImageError(undefined);
  }, [editing, product]);

  async function pickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = pickError(file);
    setImageError(problem ?? undefined);
    if (problem) return;
    setPreparing(true);
    try {
      const small = await shrinkImage(file);
      setImageFile(small);
      setImage(await toDataUrl(small));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "This image could not be read.");
    }
    setPreparing(false);
  }

  const ingredientOptions = data.ingredients.map((i) => ({
    value: i.id,
    label: `${i.name} (${i.unit})`,
  }));
  const unitOf = (id: string) => data.ingredients.find((i) => i.id === id)?.unit ?? "";
  const setSize = (s: Size, patch: Partial<SizeDraft>) =>
    setDraft((d) => ({ ...d, sizes: { ...d.sizes, [s]: { ...d.sizes[s], ...patch } } }));
  const setLine = (s: Size, key: number, patch: Partial<Line>) =>
    setSize(s, {
      lines: draft.sizes[s].lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const found: Record<string, string> = {};
    if (!draft.name.trim()) found.name = "Enter a name.";
    if (!draft.seriesId) found.seriesId = "Pick a series.";
    const sizes = SIZES.filter((s) => draft.sizes[s].on).map((s, i) => {
      const d = draft.sizes[s];
      const priceCentavos = parsePesos(d.price);
      if (priceCentavos === null)
        found[`sizes.${i}.priceCentavos`] = "Enter a price like 49 or 49.50.";
      const lines = d.lines.filter((l) => l.ingredientId || l.qty);
      if (lines.length === 0) found[`sizes.${i}.recipe`] = "Add at least one ingredient.";
      const recipe = lines.map((l) => {
        const qty = parseDecimal(l.qty, 3);
        if (!l.ingredientId) found[`sizes.${i}.recipe`] = "Pick an ingredient on every line.";
        else if (qty === null || qty <= 0)
          found[`sizes.${i}.recipe`] = "Enter a quantity above 0 on every line.";
        return { ingredientId: l.ingredientId, qty: qty ?? 0 };
      });
      if (new Set(recipe.map((r) => r.ingredientId)).size !== recipe.length)
        found[`sizes.${i}.recipe`] = "Use each ingredient once per size.";
      return { size: s, priceCentavos: priceCentavos ?? 0, recipe };
    });
    if (sizes.length === 0) found.sizes = "Sell at least one size.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    const body = { name: draft.name, seriesId: draft.seriesId, isActive: draft.isActive, sizes };
    try {
      const { id } = product
        ? await sendJson<{ id: string }>(`/api/v1/admin/products/${product.id}`, "PATCH", body)
        : await sendJson<{ id: string }>("/api/v1/admin/products", "POST", body);
      const imageUrl = `/api/v1/admin/products/${id}/image`;
      const saved = `${draft.name.trim()} ${product ? "updated" : "added"}`;
      // The product is saved by now: a photo failure must not invite a second (duplicate) save.
      try {
        if (imageFile) {
          const form = new FormData();
          form.append("file", imageFile);
          await api(imageUrl, { method: "POST", body: form });
        } else if (!image && product?.image) await api(imageUrl, { method: "DELETE" });
      } catch (err) {
        onSaved(
          `${saved}, but the photo was not saved: ${err instanceof Error ? err.message : err}`,
        );
        setPending(false);
        return;
      }
      onSaved(`${saved}. Kiosk gets it on next sync.`);
    } catch (err) {
      const details = err instanceof ApiError ? err.details : [];
      setErrors(
        details.length > 0
          ? Object.fromEntries(details.map((f) => [f.field, f.message]))
          : { form: err instanceof ApiError ? err.message : String(err) },
      );
    }
    setPending(false);
  }

  // Errors are keyed by the index among the sizes being sent, matching the API's field paths.
  const sentIndex = (s: Size) => SIZES.filter((x) => draft.sizes[x].on).indexOf(s);
  const sizeError = (s: Size, field: string) =>
    errors[`sizes.${sentIndex(s)}.${field}`] ??
    Object.entries(errors).find(([k]) => k.startsWith(`sizes.${sentIndex(s)}.${field}.`))?.[1];

  return (
    <Sheet
      open={editing !== null}
      onClose={onClose}
      placement="center"
      title={product ? `Edit ${product.name}` : "Add product"}
    >
      {editing && (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field
            label="Name"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            maxLength={120}
            error={errors.name}
            autoFocus
          />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Photo (optional)</span>
            <div className="flex items-center gap-4">
              <ProductImage src={image} className="size-24 rounded-full" />
              <div className="flex flex-col gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={pickImage}
                  className="sr-only"
                  aria-label="Product photo"
                  tabIndex={-1}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="min-h-11"
                    loading={preparing}
                    onClick={() => fileRef.current?.click()}
                  >
                    {!preparing && <ImagePlus aria-hidden className="size-4" strokeWidth={1.5} />}
                    {image ? "Replace photo" : "Upload photo"}
                  </Button>
                  {image && (
                    <Button
                      variant="destructive"
                      className="min-h-11"
                      disabled={preparing}
                      onClick={() => {
                        setImage(null);
                        setImageFile(null);
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted">PNG, JPEG or WebP. Resized for the kiosk.</p>
              </div>
            </div>
            {imageError && (
              <p role="alert" className="text-xs text-low">
                {imageError}
              </p>
            )}
          </div>
          <Select
            label="Series"
            value={draft.seriesId}
            options={data.series.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(seriesId) => setDraft({ ...draft, seriesId })}
            placeholder="Pick a series"
            error={errors.seriesId}
          />
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
              className="size-5 accent-brand"
            />
            Show on the kiosk
          </label>

          {SIZES.map((s) => {
            const d = draft.sizes[s];
            const recipeError = sizeError(s, "recipe");
            return (
              <fieldset key={s} className="flex flex-col gap-3 rounded-lg border border-line p-4">
                <legend className="px-1 text-sm font-semibold">{SIZE_NAME[s]}</legend>
                <label className="flex items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={d.on}
                    onChange={(e) => setSize(s, { on: e.target.checked })}
                    className="size-5 accent-brand"
                  />
                  Sell {SIZE_NAME[s]}
                </label>
                {d.on && (
                  <>
                    <NumberField
                      label={`${SIZE_NAME[s]} price (₱)`}
                      decimals={2}
                      value={d.price}
                      onValueChange={(price) => setSize(s, { price })}
                      error={sizeError(s, "priceCentavos")}
                    />
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium">How it&rsquo;s made</span>
                      {d.lines.map((l, n) => (
                        <div key={l.key} className="flex items-start gap-2">
                          <Select
                            label={`${SIZE_NAME[s]} ingredient ${n + 1}`}
                            hideLabel
                            value={l.ingredientId}
                            options={ingredientOptions}
                            onChange={(ingredientId) => setLine(s, l.key, { ingredientId })}
                            placeholder="Ingredient"
                            className="min-w-0 flex-1"
                          />
                          {/* inputClass is w-full: the wrapper sets the width. */}
                          <div className="w-24 shrink-0">
                            <input
                              aria-label={`${SIZE_NAME[s]} ingredient ${n + 1} quantity`}
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="Qty"
                              value={l.qty}
                              onChange={(e) =>
                                setLine(s, l.key, {
                                  qty: sanitizeNumber(e.target.value, { decimals: 3 }),
                                })
                              }
                              className={`${inputClass} text-right tabular-nums`}
                            />
                          </div>
                          <span className="w-12 shrink-0 self-center text-sm text-text-2">
                            {unitOf(l.ingredientId)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${SIZE_NAME[s]} ingredient ${n + 1}`}
                            onClick={() =>
                              setSize(s, { lines: d.lines.filter((x) => x.key !== l.key) })
                            }
                            className="inline-flex size-11 shrink-0 items-center justify-center rounded hover:bg-raised"
                          >
                            <X aria-hidden className="size-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      ))}
                      {recipeError && <p className="text-xs text-low">{recipeError}</p>}
                      <Button
                        variant="ghost"
                        className="min-h-11 self-start"
                        onClick={() => setSize(s, { lines: [...d.lines, line()] })}
                      >
                        <Plus aria-hidden className="size-4" strokeWidth={2} />
                        Add ingredient
                      </Button>
                    </div>
                  </>
                )}
              </fieldset>
            );
          })}
          {errors.sizes && <p className="text-sm text-low">{errors.sizes}</p>}
          {errors.form && (
            <p role="alert" className="text-sm text-low">
              {errors.form}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="min-h-11"
              loading={pending}
              disabled={preparing}
            >
              {product ? "Save changes" : "Add product"}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function DeleteProductDialog({
  product,
  onClose,
  onDeleted,
}: {
  product: Product | null;
  onClose: () => void;
  onDeleted: (archived: boolean) => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  useEffect(() => setError(undefined), [product]);

  async function remove() {
    if (!product) return;
    setPending(true);
    try {
      const r = await sendJson<{ archived: boolean }>(
        `/api/v1/admin/products/${product.id}`,
        "DELETE",
        {},
      );
      onDeleted(r.archived);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    }
    setPending(false);
  }

  return (
    <Sheet
      open={product !== null}
      onClose={onClose}
      placement="center"
      dismissible={false}
      title="Delete product"
    >
      {product && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            {product.hasOrders
              ? `${product.name} has past orders, so it will be archived: hidden from the kiosk and Prices, with order history kept. Turn on “Show on the kiosk” to bring it back.`
              : `Delete ${product.name} with its sizes and recipes? This cannot be undone.`}
          </p>
          {error && (
            <p role="alert" className="text-sm text-low">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button variant="destructive" className="min-h-11" loading={pending} onClick={remove}>
              {product.hasOrders ? "Archive product" : "Delete product"}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
