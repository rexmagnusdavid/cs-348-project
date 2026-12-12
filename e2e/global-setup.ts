// Runs once before the tests: reset the database to the sample data.
import { execSync } from 'node:child_process';

export default function globalSetup() {
  execSync('npm run db:init', { stdio: 'inherit' });
}
