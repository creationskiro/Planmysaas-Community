import { Metadata } from "next"
import { DashboardClient } from "./dashboard-client-v3"

export const metadata: Metadata = { title: "Dashboard | Plan My SaaS" }

export default function DashboardPage() {
  return <DashboardClient />
}
