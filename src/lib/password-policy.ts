/**
 * One password rule for every place a password is set (signup, reset, set,
 * change). They had drifted: change-password accepted any 8 characters while
 * reset required a letter and a number.
 *
 * Upper bound: bcrypt only reads the first 72 bytes, so a longer password
 * would silently match on its prefix. Rejecting it is clearer than truncating.
 */
export function passwordPolicyError(password: unknown): string | null {
  if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters."
  if (new TextEncoder().encode(password).length > 72) return "Password must be at most 72 characters."
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Password must include at least one letter and one number."
  return null
}

/**
 * The value to hand bcrypt.compare. bcrypt reads only 72 bytes, but it still
 * encodes the whole string first, so a 1 MB "password" costs real CPU on
 * every sign-in attempt. Anything that is not a string or is far past any
 * real password becomes "", which compares as a wrong password: same answer,
 * no extra work, nothing to tell an attacker.
 */
export const PASSWORD_COMPARE_MAX = 256

export function passwordForCompare(password: unknown): string {
  return typeof password === "string" && password.length <= PASSWORD_COMPARE_MAX ? password : ""
}
