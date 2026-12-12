import path from 'node:path';
import connectPgSimple from 'connect-pg-simple';
import express from 'express';
import session from 'express-session';
import { pool } from './db.js';
import { errorHandler } from './http.js';
import accountRoutes from './routes/account.js';
import authRoutes from './routes/auth.js';
import lookupRoutes from './routes/lookups.js';
import reportRoutes from './routes/report.js';
import tripRoutes from './routes/trips.js';

const app = express();
const PgSession = connectPgSimple(session);
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
  app.set('trust proxy', 1); // behind the cloud provider's HTTPS proxy
  if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET must be set in production');
}

app.use(express.json());
app.use(
  session({
    // Sessions are stored in PostgreSQL so they survive restarts / multiple instances.
    store: new PgSession({ pool, tableName: 'session', createTableIfMissing: true }),
    secret: process.env.SESSION_SECRET ?? 'dev-only-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 1000 * 60 * 60 * 8 },
  }),
);

app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api', lookupRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/report', reportRoutes);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// In production, Express also serves the built React app.
const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
app.use(express.static(clientDist));
app.get(/^\/(?!api).*/, (_req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'));
});

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
