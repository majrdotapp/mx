// Returns `to` only when it is a path on this site. Otherwise it returns
// `fallback`. The login and signup pages read `redirectTo` from the address,
// so a value such as `javascript:...` or `https://other.site` must never reach
// `window.location`.
export const safeRedirect = (to: string | undefined, fallback: string) => {
  if (
    !to ||
    !to.startsWith('/') ||
    to.startsWith('//') ||
    to.startsWith('/\\')
  ) {
    return fallback
  }
  return to
}
