import type { ErrorRequestHandler, Request } from 'express';
import { ZodError } from 'zod';

/** Throw this from a route handler to send a specific status code and message. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The logged-in user's id. Only call this behind `requireLogin`. */
export function currentUserId(req: Request): number {
  const id = req.session.userId;
  if (id === undefined) throw new HttpError(401, 'Please log in');
  return id;
}

// PostgreSQL error codes we translate into readable 400 responses.
const PG_MESSAGES: Record<string, string> = {
  '23503': 'A referenced record (destination, transport mode, or user) does not exist.',
  '23514': 'Invalid values: check that the end date is after the start date and amounts are not negative.',
  '23505': 'That record already exists.',
  '22P02': 'Invalid input format.',
  '22003': 'A number is out of range.',
};

/** Express 5 forwards errors thrown in async handlers here. */
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
  } else if (err instanceof ZodError) {
    res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input' });
  } else if (isPgError(err) && PG_MESSAGES[err.code]) {
    res.status(400).json({ error: PG_MESSAGES[err.code] });
  } else {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

function isPgError(err: unknown): err is { code: string } {
  return typeof err === 'object' && err !== null && typeof (err as { code?: unknown }).code === 'string';
}
