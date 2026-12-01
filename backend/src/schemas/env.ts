import z from 'zod'

import { serializedObjectId } from './globals'

// ---------------------------------------------------------------------------------------------------------

export const envKeys = ['NODE_ENV', 'HOST', 'PORT', 'JWT_SECRET', 'JWT_ENCODING', 'HCAPTCHA_SECRET', 'CLIENT_URL', 'CLIENT_VERIFY', 'CLIENT_RESET', 'FS_SERVER_ROOT', 'FS_FILES_ROOT', 'FS_DOTNET', 'PROXY', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USERNAME', 'SMTP_PASSWORD', 'SMTP_FROM', 'DISABLE_TOKEN_EXPIRATION', 'DISABLE_PASSWORD_VALIDATOR', 'DISABLE_CAPTCHA_VALIDATION', 'DISABLE_MAIL_SERVICE', 'DISABLE_AWS'] as const

export const serverEnvObject = z.object({
	// Server configuration
	NODE_ENV: z.enum(['development', 'production']).optional().default('production'),
	HOST: z.string().optional(),
	PORT: z.number().positive().optional().default(5000),
	JWT_SECRET: z.string(),
	JWT_ENCODING: z.enum(['hex', 'base64', 'base64url', 'utf8']).optional().default('utf8'),
	HCAPTCHA_SECRET: z.string(),

	// Client configuration
	CLIENT_URL: z.string(),
	CLIENT_VERIFY: z.string(),
	CLIENT_RESET: z.string(),

	// File System configuration
	FS_SERVER_ROOT: z.string().optional(),
	FS_FILES_ROOT: z.string().optional(),
	FS_DOTNET: z.string().optional(),

	// Connection configuration
	PROXY: z.boolean().optional(),

	// Mailing Service (Simple Mail Transfer Protocol)
	SMTP_HOST: z.string(),
	SMTP_PORT: z.int(),
	SMTP_SECURE: z.boolean(),
	SMTP_USERNAME: z.string(),
	SMTP_PASSWORD: z.string(),
	SMTP_FROM: z.string(),

	// Modifiers
	DISABLE_TOKEN_EXPIRATION: z.boolean().optional().default(false),
	DISABLE_PASSWORD_VALIDATOR: z.boolean().optional().default(false),
	DISABLE_CAPTCHA_VALIDATION: z.boolean().optional().default(false),
	DISABLE_MAIL_SERVICE: z.boolean().optional().default(false),
	DISABLE_AWS: z.boolean().optional().default(false),
})

export type ServerEnvObject = z.infer<typeof serverEnvObject>
export type ServerEnvObjectKeys = keyof ServerEnvObject

// ---------------------------------------------------------------------------------------------------------

export const signedUserTokenObjectSchema = z.object({
	sub: serializedObjectId,
})
export type SignedUserTokenObject = z.infer<typeof signedUserTokenObjectSchema>

export const decodedUserTokenObjectSchema = z.object({
	sub: serializedObjectId,
	iat: z.int(),
	exp: z.int(),
})
export type DecodedUserTokenObject = z.infer<typeof decodedUserTokenObjectSchema>
