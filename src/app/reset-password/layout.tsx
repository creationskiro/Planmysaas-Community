import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Reset password — PlanMySaaS",
  robots: { index: false, follow: false, nocache: true },
  // Referrer-Policy override — the reset token arrives as a query param, so
  // any outbound link (or even a prefetch) could leak it via the Referer
  // header. Belt-and-suspenders with the client's history.replaceState scrub.
  // (userflow audit P1-7)
  referrer: "no-referrer",
}

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
