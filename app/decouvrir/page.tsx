import { redirect } from "next/navigation";

// The landing now lives on the home page; keep old /decouvrir links working.
export default function Page() {
  redirect("/");
}
