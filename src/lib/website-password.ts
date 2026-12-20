// Supabase rejects new passwords above this UTF-8 byte limit. Keep sign-in
// independent so the client never rewrites or truncates existing credentials.
export function newPasswordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters for your password.";
  if (new TextEncoder().encode(password).length > 72)
    return "Use a shorter password. Passwords can be up to 72 bytes.";
  return null;
}
