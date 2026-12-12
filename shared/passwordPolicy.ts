/**
 * Minimum length for a password that is being set: a new account, a reset or
 * a change. Existing passwords shorter than this keep working at sign-in; the
 * rule applies only when a password is chosen.
 */
export const MIN_PASSWORD_LENGTH = 10;

export const PASSWORD_TOO_SHORT_MESSAGE = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;

export function isPasswordTooShort(password: string): boolean {
  return password.trim().length < MIN_PASSWORD_LENGTH;
}
