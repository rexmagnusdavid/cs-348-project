import type { User } from '@trip-planner/shared';
import { Loader2Icon } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '../api.ts';
import { LOGIN_BACKGROUND_SRC } from '../config.ts';
import Logo from '../Logo.tsx';

type Mode = 'login' | 'register';
interface LoginForm {
  username: string;
  displayName: string;
  password: string;
}

/** The /login and /signup pages. After success, App redirects to the page the user wanted. */
export default function Login({ mode, onLogin }: { mode: Mode; onLogin: (user: User) => void }) {
  const [form, setForm] = useState<LoginForm>({ username: '', displayName: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Passed along so "where to go after login" survives switching between /login and /signup.
  const redirectState = useLocation().state as unknown;
  const isLogin = mode === 'login';

  const update = (field: keyof LoginForm) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [field]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      onLogin(await api<User>(`/auth/${mode}`, { method: 'POST', body: form }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-background bg-cover bg-center p-4"
      style={{ backgroundImage: `url(${LOGIN_BACKGROUND_SRC})` }}
    >
      <Card className="w-full max-w-sm animate-in bg-card/85 shadow-2xl backdrop-blur-md fade-in zoom-in-95 slide-in-from-bottom-4 duration-500 ease-out">
        <CardHeader>
          <Logo size={36} className="mb-3 text-xl" />
          <CardTitle className="text-xl">{isLogin ? 'Log in' : 'Create an account'}</CardTitle>
          <CardDescription>
            {isLogin ? 'Welcome back! Plan your next trip.' : 'Start planning trips with your friends.'}
          </CardDescription>
        </CardHeader>
        <form onSubmit={(e) => void submit(e)}>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="username">Username</FieldLabel>
                <Input
                  id="username"
                  value={form.username}
                  onChange={update('username')}
                  autoComplete="username"
                  autoFocus
                  required
                />
              </Field>
              {!isLogin && (
                <Field>
                  <FieldLabel htmlFor="displayName">Display name</FieldLabel>
                  <Input
                    id="displayName"
                    value={form.displayName}
                    onChange={update('displayName')}
                    required
                  />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={update('password')}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  required
                />
              </Field>
              <ErrorAlert message={error} />
            </FieldGroup>
          </CardContent>
          <CardFooter className="mt-6 flex-col gap-3">
            <Button type="submit" className="w-full" disabled={busy}>
              {busy && <Loader2Icon className="animate-spin" />}
              {isLogin ? 'Log in' : 'Sign up'}
            </Button>
            <p className="text-sm text-muted-foreground">
              {isLogin ? 'Need an account? ' : 'Have an account? '}
              <Link
                to={isLogin ? '/signup' : '/login'}
                state={redirectState}
                className="text-primary underline-offset-4 hover:underline"
              >
                {isLogin ? 'Sign up' : 'Log in'}
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
