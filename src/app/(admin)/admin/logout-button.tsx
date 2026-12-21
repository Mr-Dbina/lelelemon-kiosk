"use client";

export function LogoutButton() {
  async function logout() {
    await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/admin/login");
  }
  return (
    <button
      type="button"
      onClick={logout}
      className="h-10 rounded border border-field-line px-4 text-sm text-text hover:bg-raised"
    >
      Sign out
    </button>
  );
}
