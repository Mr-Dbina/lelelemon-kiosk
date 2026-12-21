"use client";

import { LogOut } from "lucide-react";

export function LogoutButton({
  className = "",
  labelClass = "",
}: {
  className?: string;
  labelClass?: string;
}) {
  async function logout() {
    await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/admin/login");
  }
  return (
    <button type="button" onClick={logout} className={className}>
      <LogOut aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
      <span className={labelClass}>Sign out</span>
    </button>
  );
}
