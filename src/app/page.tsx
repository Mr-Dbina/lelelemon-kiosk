import { redirect } from "next/navigation";

// `/` has no screen of its own: send visitors to the kiosk.
export default function RootPage() {
  redirect("/kiosk");
}
