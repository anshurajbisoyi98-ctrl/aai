import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SIM_CLOCK: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  CLINICAL_SIGNOFF: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ESCALATION_TICK_SECONDS: z.coerce.number().positive().default(10),
  PASSWORD_SESSION_IDLE_MINUTES: z.coerce.number().positive().default(15),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  /** Printed on token slips. Set to the hospital's own helpline; left blank, slips omit it. */
  HELPLINE_NUMBER: z.string().default(''),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = envSchema.parse(env);
  if (config.NODE_ENV === 'production' && config.SIM_CLOCK) {
    throw new Error('SIM_CLOCK must never be enabled in production');
  }
  return config;
}
