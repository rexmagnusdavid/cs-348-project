// Account page: change your display name or password.
import type { User } from '@trip-planner/shared';
import bcrypt from 'bcryptjs';
import express from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { currentUserId, HttpError } from '../http.js';
import { displayNameSchema, passwordSchema, requireLogin } from './auth.js';

const router = express.Router();
router.use(requireLogin);

const profileSchema = z.object({ displayName: displayNameSchema });

const passwordChangeSchema = z
  .object({
    currentPassword: z.string({ error: 'Enter your current password' }).min(1, 'Enter your current password'),
    newPassword: passwordSchema,
  })
  .refine((p) => p.newPassword !== p.currentPassword, {
    message: 'The new password must be different from the current one',
  });

router.put('/profile', async (req, res) => {
  const { displayName } = profileSchema.parse(req.body);
  const { rows } = await pool.query<User>(
    `UPDATE users SET display_name = $2 WHERE user_id = $1
     RETURNING user_id, username, display_name`,
    [currentUserId(req), displayName],
  );
  res.json(rows[0]);
});

router.put('/password', async (req, res) => {
  const userId = currentUserId(req);
  const { currentPassword, newPassword } = passwordChangeSchema.parse(req.body);

  const signedOut = await withTransaction(
    async (client) => {
      // Pessimistic locking: FOR UPDATE locks this user's row until COMMIT/ROLLBACK. If two
      // password changes for the same account arrive at once, the second waits here, then reads
      // the NEW hash, so its "current password" check fails instead of both changes succeeding.
      const { rows } = await client.query<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE user_id = $1 FOR UPDATE',
        [userId],
      );
      // Re-check the current password so someone at an unlocked computer can't take over the account.
      if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
        throw new HttpError(400, 'Current password is incorrect'); // -> ROLLBACK
      }
      const newHash = await bcrypt.hash(newPassword, 10);

      // Save the new password AND sign out the user's other sessions (other browsers/devices),
      // together. The session table is managed by connect-pg-simple; `sess` is JSON.
      await client.query('UPDATE users SET password_hash = $2 WHERE user_id = $1', [userId, newHash]);
      const { rowCount } = await client.query(
        `DELETE FROM session WHERE (sess ->> 'userId')::int = $1 AND sid <> $2`,
        [userId, req.sessionID],
      );
      return rowCount ?? 0;
    },
    // READ COMMITTED (not REPEATABLE READ): after waiting for the lock, FOR UPDATE then reads the
    // newest committed row, which is exactly what the check needs. (At REPEATABLE READ the
    // waiting transaction would fail with a serialization error instead.)
    { isolation: 'READ COMMITTED' },
  );

  res.json({ ok: true, signedOutSessions: signedOut });
});

export default router;
