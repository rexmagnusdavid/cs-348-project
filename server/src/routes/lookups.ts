// Endpoints that feed the drop-down lists and check-boxes in the UI.
// Nothing in the front end is hard-coded: these lists always come from the database.
import type { Destination, TransportMode, User } from '@trip-planner/shared';
import express from 'express';
import { pool } from '../db.js';
import { z } from 'zod';
import { currentUserId, HttpError } from '../http.js';
import { requireLogin } from './auth.js';

// requireLogin is added per route (not router.use) because this router is mounted at /api
// and would otherwise also catch unknown /api paths.
const router = express.Router();

// Destination drop-down (trip form + report filter)
router.get('/destinations', requireLogin, async (_req, res) => {
  const { rows } = await pool.query<Destination>(
    'SELECT destination_id, city, country FROM destinations ORDER BY country, city',
  );
  res.json(rows);
});

// Transport-mode drop-down (trip form + report filter)
router.get('/transport-modes', requireLogin, async (_req, res) => {
  const { rows } = await pool.query<TransportMode>('SELECT mode_id, name FROM transport_modes ORDER BY name');
  res.json(rows);
});

// Companion search in the trip form: finds ONE user by their exact username.
// There is deliberately no endpoint that lists users, so nobody can browse who else has an account.
const lookupSchema = z.object({
  username: z
    .string({ error: 'Enter a username' })
    .trim()
    .toLowerCase()
    .transform((name) => name.replace(/^@/, '')) // accept "@alice" as well as "alice"
    .pipe(z.string().min(1, 'Enter a username').max(30)),
});

router.get('/users/lookup', requireLogin, async (req, res) => {
  const { username } = lookupSchema.parse(req.query);
  const { rows } = await pool.query<User>(
    'SELECT user_id, username, display_name FROM users WHERE username = $1',
    [username],
  );
  const user = rows[0];
  if (!user) throw new HttpError(404, `No user named @${username}`);
  if (user.user_id === currentUserId(req)) throw new HttpError(400, "That's you!");
  res.json(user);
});

export default router;
