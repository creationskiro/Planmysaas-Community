import { redirect } from "next/navigation"

// /app/settings → redirect to profile
export default function SettingsIndexPage() {
  redirect("/app/settings/profile")
}
