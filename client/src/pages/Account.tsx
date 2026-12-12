// /account: change your display name or password.
import type { User } from '@trip-planner/shared';
import { Loader2Icon } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { toast } from 'sonner';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '../api.ts';
import { useCurrentUser, useSetCurrentUser } from '../user-context.ts';

export default function Account() {
  return (
    <section className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="text-sm text-muted-foreground">Manage your profile and password.</p>
      </div>
      <ProfileForm />
      <PasswordForm />
    </section>
  );
}

function ProfileForm() {
  const user = useCurrentUser();
  const setUser = useSetCurrentUser();
  const [displayName, setDisplayName] = useState(user.display_name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      setUser(await api<User>('/account/profile', { method: 'PUT', body: { displayName } }));
      toast.success('Display name saved');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>How other travelers see you.</CardDescription>
      </CardHeader>
      <form onSubmit={(e) => void submit(e)}>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="username">Username</FieldLabel>
              <Input id="username" value={`@${user.username}`} disabled />
              <FieldDescription>
                Your username can&apos;t be changed. Friends use it to add you to trips.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="displayName">Display name</FieldLabel>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                required
              />
            </Field>
            <ErrorAlert message={error} />
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6">
          <Button type="submit" disabled={busy || displayName.trim() === user.display_name}>
            {busy && <Loader2Icon className="animate-spin" />}
            Save
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };

function PasswordForm() {
  const [form, setForm] = useState(EMPTY_PASSWORDS);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (field: keyof typeof EMPTY_PASSWORDS) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [field]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (form.newPassword !== form.confirmPassword) {
      setError('The new passwords don’t match.');
      return;
    }
    setBusy(true);
    try {
      const { signedOutSessions } = await api<{ signedOutSessions: number }>('/account/password', {
        method: 'PUT',
        body: { currentPassword: form.currentPassword, newPassword: form.newPassword },
      });
      setForm(EMPTY_PASSWORDS);
      toast.success('Password changed', {
        description:
          signedOutSessions > 0
            ? `Signed out ${signedOutSessions} other session${signedOutSessions === 1 ? '' : 's'}.`
            : undefined,
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>Changing it signs you out on your other devices.</CardDescription>
      </CardHeader>
      <form onSubmit={(e) => void submit(e)}>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="currentPassword">Current password</FieldLabel>
              <Input
                id="currentPassword"
                type="password"
                value={form.currentPassword}
                onChange={update('currentPassword')}
                autoComplete="current-password"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="newPassword">New password</FieldLabel>
              <Input
                id="newPassword"
                type="password"
                value={form.newPassword}
                onChange={update('newPassword')}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <FieldDescription>At least 8 characters.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="confirmPassword">Confirm new password</FieldLabel>
              <Input
                id="confirmPassword"
                type="password"
                value={form.confirmPassword}
                onChange={update('confirmPassword')}
                autoComplete="new-password"
                required
              />
            </Field>
            <ErrorAlert message={error} />
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6">
          <Button type="submit" disabled={busy}>
            {busy && <Loader2Icon className="animate-spin" />}
            Change password
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
