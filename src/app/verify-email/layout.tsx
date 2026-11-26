import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Verify email — PlanMySaaS",
  robots: { index: false, follow: false, nocache: true },
}

export default function VerifyEmailLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
