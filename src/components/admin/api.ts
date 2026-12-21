"use client";

import { useCallback, useEffect, useState } from "react";

// Admin client for /api/v1/admin/*: unwraps the standard envelope, sends signed-out users to the login
// page (returning here afterwards) and a pending password change to the forced settings page.

export const GENERIC_ERROR = "Something went wrong. Please try again.";

export type FieldError = { field: string; message: string };

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: FieldError[] = [],
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("NETWORK", "Can't reach the server. Check the connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 401) {
    const here = window.location.pathname + window.location.search;
    window.location.assign(`/admin/login?next=${encodeURIComponent(here)}`);
    throw new ApiError("UNAUTHORIZED", "Sign in to continue.");
  }
  if (res.status === 403 && body?.error?.code === "PASSWORD_CHANGE_REQUIRED") {
    window.location.assign("/admin/settings?force=1");
    throw new ApiError("PASSWORD_CHANGE_REQUIRED", body.error.message);
  }
  if (!body?.success) {
    const message = res.status < 500 && body?.error?.message ? body.error.message : GENERIC_ERROR;
    throw new ApiError(body?.error?.code ?? "ERROR", message, body?.error?.details ?? []);
  }
  return body.data as T;
}

export const sendJson = <T>(url: string, method: string, body: unknown) =>
  api<T>(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** GET with loading / error state; reload() refetches. Keeps the last data while reloading. */
export function useApi<T>(url: string) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({
    loading: true,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    api<T>(url).then(
      (data) => live && setState({ data, loading: false }),
      (e: Error) => live && setState((s) => ({ ...s, loading: false, error: e.message })),
    );
    return () => {
      live = false;
    };
  }, [url, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
