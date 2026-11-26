"use client"

// The signed-in user's id, for code that keeps private things in the browser
// (lib/private-storage.ts). Set by the app layout from the server session, so
// it is right on the first render and changes when the account does.

import { createContext, useContext, useEffect } from "react"
import { forgetSharedPrivateStorage } from "@/lib/private-storage"

const CurrentUserContext = createContext<string | null>(null)

export function CurrentUserProvider({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  // The pre-scoping keys mixed every account that used this browser.
  useEffect(() => { forgetSharedPrivateStorage() }, [])
  return <CurrentUserContext.Provider value={userId}>{children}</CurrentUserContext.Provider>
}

/** The signed-in user's id, or null outside the app. */
export function useCurrentUserId(): string | null {
  return useContext(CurrentUserContext)
}
