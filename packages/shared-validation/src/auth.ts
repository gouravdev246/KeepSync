import { z } from 'zod';
import { USER_ROLES } from '@togethertrack/shared-types';

export const userRoleSchema = z.enum(USER_ROLES);

export const userRolesArraySchema = z
  .array(userRoleSchema)
  .min(1, { error: 'At least one user role is required.' })
  .max(USER_ROLES.length, { error: 'Too many user roles specified.' })
  .refine((roles) => new Set(roles).size === roles.length, {
    error: 'Duplicate user roles are not allowed.',
  });

export const emailSchema = z
  .string({ error: 'A valid email address is required.' })
  .trim()
  .toLowerCase()
  .max(254, { error: 'Email address is too long.' })
  .pipe(z.email({ error: 'A valid email address is required.' }));

export const passwordSchema = z
  .string({ error: 'Password is required.' })
  .min(12, { error: 'Password must be at least 12 characters long.' })
  .max(128, { error: 'Password must not exceed 128 characters.' });

export const loginPasswordSchema = z
  .string({ error: 'Password is required.' })
  .min(1, { error: 'Password is required.' })
  .max(128, { error: 'Password must not exceed 128 characters.' });

export const refreshTokenSchema = z
  .string({ error: 'Refresh token is required.' })
  .trim()
  .min(16, { error: 'Invalid refresh token format.' })
  .max(512, { error: 'Invalid refresh token format.' });

export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  roles: userRolesArraySchema.optional(),
});

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: loginPasswordSchema,
});

export const refreshRequestSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
});

export const logoutRequestSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
});

export const deleteAccountRequestSchema = z.strictObject({
  password: loginPasswordSchema,
});
