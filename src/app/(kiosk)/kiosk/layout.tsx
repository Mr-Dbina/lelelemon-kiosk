import type { ReactNode } from "react";
import { SwUpdatePrompt } from "@/components/ui/sw-update-prompt";

// The service worker is registered and its reload prompt shown only on the kiosk, never on /admin.
export default function KioskLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <SwUpdatePrompt />
    </>
  );
}
