"use client";

import { useEffect, useState } from "react";

export function SwUpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    // First install also fires controllerchange; reload only when replacing an old version.
    const hadController = Boolean(sw.controller);
    let reloading = false;
    const onControllerChange = () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    };
    sw.addEventListener("controllerchange", onControllerChange);

    sw.register("/sw.js")
      .then((reg) => {
        if (reg.waiting && sw.controller) setWaiting(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const next = reg.installing;
          next?.addEventListener("statechange", () => {
            if (next.state === "installed" && sw.controller) setWaiting(next);
          });
        });
      })
      .catch((error: unknown) => console.error("Service worker registration failed", error));

    return () => sw.removeEventListener("controllerchange", onControllerChange);
  }, []);

  if (!waiting) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded border border-line bg-surface px-4 py-3 text-text shadow-lg"
    >
      <span>A new version is ready.</span>
      <button
        type="button"
        onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}
        className="min-h-kiosk rounded bg-brand px-4 font-semibold text-on-brand transition-colors duration-150 ease-out hover:bg-brand-hover"
      >
        Reload
      </button>
    </div>
  );
}
