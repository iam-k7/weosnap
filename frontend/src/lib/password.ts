// Mirrors the Supabase Auth setting "Lowercase, uppercase letters and digits" (min length 8).
// Supabase enforces it too; this only gives a clear message before the request.
export const PASSWORD_HINT = "8+ characters, with uppercase and lowercase letters and a digit";

/** Why a new password is not allowed, or null if it is. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8 || pw.length > 72) return "Password must be 8–72 characters.";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw))
    return "Password needs an uppercase letter, a lowercase letter and a digit.";
  return null;
}
