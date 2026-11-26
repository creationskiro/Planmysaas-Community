import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Activate your account — PlanMySaaS",
  robots: { index: false, follow: false, nocache: true },
  // Referrer-Policy override — the activation token arrives as a query param,
  // so any outbound link (or even a prefetch) could leak it via the Referer
  // header. Belt-and-suspenders with the client's history.replaceState scrub.
  referrer: "no-referrer",
}

export default function SetPasswordLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
