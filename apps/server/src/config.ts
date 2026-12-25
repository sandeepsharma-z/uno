import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_ORIGIN: z.url().default("http://localhost:3000"),
  SECONDARY_APP_ORIGIN: z.url().optional(),
  DATABASE_URL: z.string().min(1),
  SESSION_COOKIE_NAME: z.string().min(1).default("unobash_session"),
  SESSION_TOKEN_PEPPER: z.string().min(32),
  CSRF_SECRET: z.string().min(32),
  ROOM_IDLE_EXPIRY_MINUTES: z.coerce.number().int().min(15).max(1440).default(120),
  RECONNECT_GRACE_SECONDS: z.coerce.number().int().min(15).max(600).default(90),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  TRUST_PROXY: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
});

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  return configSchema.parse(environment);
}
