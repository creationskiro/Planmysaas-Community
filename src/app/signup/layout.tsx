import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Sign up — PlanMySaaS",
  description: "Create your PlanMySaaS account.",
  robots: { index: false, follow: false, nocache: true },
}

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
