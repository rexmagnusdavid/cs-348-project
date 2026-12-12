import type { User } from '@trip-planner/shared';
import bcrypt from 'bcryptjs';
import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { HttpError } from '../http.js';

const router = express.Router();

/** Middleware used by every protected route. */
export const requireLogin: RequestHandler = (req, res, next) => {
  if (req.session.userId === undefined) {
    res.status(401).json({ error: 'Please log in' });
    return;
  }
  next();
};

// Field rules shared by sign-up and the account page.
export const displayNameSchema = z
  .string({ error: 'Display name is required' })
  .trim()
  .min(1, 'Display name is required')
  .max(60, 'Display name can be at most 60 characters');

export const passwordSchema = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password can be at most 72 characters'); // bcrypt only uses the first 72 bytes

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,30}$/, 'Username must be 3-30 letters, digits, or underscores'),
  displayName: displayNameSchema,
  password: passwordSchema,
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase(),
  password: z.string(),
});

/** Starts a fresh session for the user (new session id prevents session fixation). */
function logIn(req: express.Request, userId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err as Error);
      req.session.userId = userId;
      resolve();
    });
  });
}

router.post('/register', async (req, res) => {
  const { username, displayName, password } = registerSchema.parse(req.body);
  const hash = await bcrypt.hash(password, 10);

  // The UNIQUE constraint on username rejects duplicates, even if two people register at once.
  const { rows } = await pool.query<User>(
    `INSERT INTO users (username, password_hash, display_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (username) DO NOTHING
     RETURNING user_id, username, display_name`,
    [username, hash, displayName],
  );
  const user = rows[0];
  if (!user) throw new HttpError(409, 'That username is taken');

  await logIn(req, user.user_id);
  res.status(201).json(user);
});

router.post('/login', async (req, res) => {
  const { username, password } = loginSchema.parse(req.body);

  const { rows } = await pool.query<User & { password_hash: string }>(
    'SELECT user_id, username, display_name, password_hash FROM users WHERE username = $1',
    [username],
  );
  const row = rows[0];
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    throw new HttpError(401, 'Invalid username or password');
  }

  await logIn(req, row.user_id);
  const user: User = { user_id: row.user_id, username: row.username, display_name: row.display_name };
  res.json(user);
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.json({ ok: true });
  });
});

router.get('/me', async (req, res) => {
  if (req.session.userId === undefined) {
    res.json(null);
    return;
  }
  const { rows } = await pool.query<User>(
    'SELECT user_id, username, display_name FROM users WHERE user_id = $1',
    [req.session.userId],
  );
  res.json(rows[0] ?? null);
});

export default router;
