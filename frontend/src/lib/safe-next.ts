/** Only allow same-origin relative redirects ("/c/123"), never "//evil.com" or "https://…". */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
