"use client";

import { ImageOff, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Toast } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { QR_MAX_BYTES, QR_TYPES } from "@/lib/admin/qr";
import { api, ApiError, sendJson, useApi } from "./api";
import { ErrorState } from "./states";

type Data = { username: string; shopName: string; gcashQr: string | null };

const errorText = (e: unknown) =>
  e instanceof ApiError ? (e.details[0]?.message ?? e.message) : String(e);

// SCR-11 shop section (US-11, FAIL-14): shop name and GCash QR. The server re-checks every file.
export function ShopSettings() {
  const { data, error, reload } = useApi<Data>("/api/v1/admin/settings");
  const [shopName, setShopName] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>();
  const [qrError, setQrError] = useState<string>();
  const [pending, setPending] = useState<"name" | "upload" | "remove" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!data) return;
    setShopName(data.shopName);
    setQr(data.gcashQr);
  }, [data]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    if (!shopName.trim()) return setNameError("Enter a shop name.");
    setPending("name");
    setNameError(undefined);
    try {
      await sendJson("/api/v1/admin/settings", "PATCH", { shopName });
      setToast("Shop name saved. Kiosk will get it on next sync.");
    } catch (err) {
      setNameError(errorText(err));
    }
    setPending(null);
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setQrError(undefined);
    if (!(QR_TYPES as readonly string[]).includes(file.type))
      return setQrError("Use a PNG, JPEG or WebP image.");
    if (file.size > QR_MAX_BYTES) return setQrError("Use an image of 200 KB or less.");
    const form = new FormData();
    form.append("file", file);
    setPending("upload");
    try {
      const res = await api<{ gcashQr: string }>("/api/v1/admin/settings/qr", {
        method: "POST",
        body: form,
      });
      setQr(res.gcashQr);
      setToast("GCash QR saved. Kiosk will get it on next sync.");
    } catch (err) {
      setQrError(errorText(err));
    }
    setPending(null);
  }

  async function remove() {
    setPending("remove");
    setQrError(undefined);
    try {
      await api("/api/v1/admin/settings/qr", { method: "DELETE" });
      setQr(null);
      setToast("GCash QR removed");
    } catch (err) {
      setQrError(errorText(err));
    }
    setPending(null);
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-96 w-full" />;

  return (
    <>
      <section className="rounded border border-line bg-surface p-6" aria-labelledby="qr-heading">
        <h2 id="qr-heading" className="mb-4 font-display text-[22px] font-semibold text-text">
          GCash QR
        </h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="flex size-48 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-raised">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL preview, nothing to optimise
              <img src={qr} alt="Current GCash QR code" className="size-full object-contain" />
            ) : (
              <span className="flex flex-col items-center gap-2 px-4 text-center text-sm text-text-2">
                <ImageOff aria-hidden className="size-6" strokeWidth={1.5} />
                No GCash QR set
              </span>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-2">
              PNG, JPEG or WebP, up to 200 KB. The kiosk shows it on the GCash screen.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept={QR_TYPES.join(",")}
              onChange={upload}
              className="sr-only"
              aria-label="GCash QR image"
              tabIndex={-1}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                className="min-h-11"
                loading={pending === "upload"}
                disabled={pending !== null}
                onClick={() => fileRef.current?.click()}
              >
                {pending !== "upload" && (
                  <Upload aria-hidden className="size-4" strokeWidth={1.5} />
                )}
                {pending === "upload" ? "Uploading…" : qr ? "Replace image" : "Upload image"}
              </Button>
              {qr && (
                <Button
                  variant="destructive"
                  className="min-h-11"
                  loading={pending === "remove"}
                  disabled={pending !== null}
                  onClick={remove}
                >
                  Remove
                </Button>
              )}
            </div>
            {qrError && (
              <p role="alert" className="text-sm text-low">
                {qrError}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded border border-line bg-surface p-6" aria-labelledby="shop-heading">
        <h2 id="shop-heading" className="mb-4 font-display text-[22px] font-semibold text-text">
          Shop
        </h2>
        <form onSubmit={saveName} className="flex flex-col gap-4" noValidate>
          <Field
            label="Shop name"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            maxLength={120}
            error={nameError}
            hint="Shown on the kiosk top bar."
          />
          <Button
            type="submit"
            variant="primary"
            className="min-h-11 self-start"
            loading={pending === "name"}
          >
            Save shop name
          </Button>
        </form>
      </section>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
