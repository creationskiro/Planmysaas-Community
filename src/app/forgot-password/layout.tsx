import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Forgot password — PlanMySaaS",
  robots: { index: false, follow: false, nocache: true },
}

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
