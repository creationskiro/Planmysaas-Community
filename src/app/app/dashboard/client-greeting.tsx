"use client"

import { useSyncExternalStore } from "react"

function getGreeting(): string {
  const h = new Date().getHours()
  if (h < 12) return "Good morning"
  if (h < 17) return "Good afternoon"
  return "Good evening"
}

const noopSubscribe = () => () => {}
const serverSnapshot = () => null

/**
 * "Good evening, <name>" — the time of day is the visitor's, not the server's,
 * so it can only be decided in the browser.
 *
 * This used to swap the fragment's children after mount: one bare text node
 * (the name) became three (greeting, ", ", name). Bare text nodes with a
 * changing count are the exact shape that breaks when anything else touches the
 * DOM — Google Translate and similar extensions replace text nodes with their
 * own elements, and React then tries to remove a node its parent no longer
 * owns. That surfaces as "NotFoundError: Failed to execute 'removeChild' on
 * 'Node'", which is what a customer hit on the dashboard.
 *
 * Now it renders one element containing one text node, whose content changes
 * and whose structure never does. useSyncExternalStore gives a stable server
 * snapshot, so there is no hydration mismatch either.
 */
export function ClientGreeting({ userName }: { userName: string }) {
  const greeting = useSyncExternalStore(noopSubscribe, getGreeting, serverSnapshot)
  return <span>{greeting ? `${greeting}, ${userName}` : userName}</span>
}
