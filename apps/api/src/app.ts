import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import type { Deps } from './http/context.ts';
import { AppError } from './http/errors.ts';
import { mountRoute, type AnyRouteDef } from './http/route.ts';
import { adminRoutes } from './routes/admin.ts';
import { authRoutes } from './routes/auth.ts';
import { deviceRoutes } from './routes/devices.ts';
import { dutyRoutes } from './routes/duty.ts';
import { escalationRoutes } from './routes/escalations.ts';
import { healthRoutes } from './routes/health.ts';
import { patientRoutes } from './routes/patients.ts';
import { visitRoutes } from './routes/visits.ts';
import { triageRoutes } from './routes/triage.ts';
import { boardRoutes } from './routes/board.ts';

/** Every route in the API. Anything not listed here does not exist (deny by default). */
export const allRoutes: AnyRouteDef[] = [
  ...healthRoutes,
  ...authRoutes,
  ...deviceRoutes,
  ...dutyRoutes,
  ...escalationRoutes,
  ...adminRoutes,
  ...patientRoutes,
  ...visitRoutes,
  ...triageRoutes,
  ...boardRoutes,
];

export function createApp(deps: Deps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    const origin = req.header('Origin');
    if (origin && origin === deps.config.WEB_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Idempotency-Key, X-Device-Id, X-Device-Secret, X-Background',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  for (const def of allRoutes) mountRoute(app, deps, def);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', hint: 'This address does not exist.' } });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res
        .status(err.status)
        .json({ error: { code: err.code, hint: err.hint, details: err.details } });
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: { code: 'INVALID_INPUT', hint: 'Some fields are wrong.', details: err.issues },
      });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({
        error: { code: 'INVALID_JSON', hint: 'The request could not be read. Try again.' },
      });
      return;
    }
    // Log the error type only: messages from the database can contain patient data.
    const e = err as { name?: string; code?: string };
    console.error(`[api] unhandled ${e.name ?? 'Error'}${e.code ? ` (${e.code})` : ''}`);
    res.status(500).json({
      error: {
        code: 'INTERNAL',
        hint: 'Something went wrong. Use the paper form and press "Report a problem".',
      },
    });
  });

  return app;
}
