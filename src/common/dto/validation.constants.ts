import { IsStrongPasswordOptions } from 'class-validator';

export const USERNAME_MAX_LENGTH = 64;
export const NAME_MAX_LENGTH = 128;
export const EMAIL_MAX_LENGTH = 254;
// Caps the input argon2 has to hash, so a huge body cannot burn CPU.
export const PASSWORD_MAX_LENGTH = 128;

export const STRONG_PASSWORD: IsStrongPasswordOptions = {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

export const STRONG_PASSWORD_DESCRIPTION = `Min 8 and max ${PASSWORD_MAX_LENGTH} chars, with at least one lowercase, one uppercase, one number and one symbol`;

/**
 * Usernames are case-insensitive: they are stored and compared trimmed and
 * lowercase, so "John" and "john" are the same account.
 */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

/** class-transformer helper for DTO username fields. */
export const toNormalizedUsername = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeUsername(value) : value;
