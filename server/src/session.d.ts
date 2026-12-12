import 'express-session';

// Tell TypeScript what we store in the session.
declare module 'express-session' {
  interface SessionData {
    userId: number;
  }
}
