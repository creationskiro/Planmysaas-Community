import { redirect } from "next/navigation"

// The install has no marketing site: "/" goes straight to the app (and the
// proxy sends a signed-out visitor on to /login).
export default function Home() {
  redirect("/app/dashboard")
}
