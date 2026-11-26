/**
 * Re-exports from the canonical mailer module.
 * This file exists for backward compatibility — send.ts and other modules
 * import { sendMail } from "./resend". All logic lives in mailer.ts.
 */
export { sendMail, getTransporter, getFrom } from "./mailer"
