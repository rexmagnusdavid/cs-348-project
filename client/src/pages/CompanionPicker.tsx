// Add companions by their exact username (like adding a friend by @handle).
// The server only confirms a username you already know; there's no list of all users to browse.
import type { Companion, User } from '@trip-planner/shared';
import { Loader2Icon, UserPlusIcon, XIcon } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '../api.ts';

interface Props {
  companions: Companion[];
  onChange: (companions: Companion[]) => void;
  ownerId: number | null; // the trip's owner can't be added as a companion
}

export default function CompanionPicker({ companions, onChange, ownerId }: Props) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function add() {
    const username = query.trim().replace(/^@/, '').toLowerCase();
    if (!username) return;
    setError('');
    if (companions.some((c) => c.username === username)) {
      setError(`@${username} is already on this trip`);
      return;
    }
    setBusy(true);
    try {
      const user = await api<User>(`/users/lookup?${new URLSearchParams({ username }).toString()}`);
      if (user.user_id === ownerId) {
        setError(`@${username} owns this trip`);
      } else {
        onChange([...companions, user]);
        setQuery('');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Enter adds the companion instead of submitting the whole trip form.
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void add();
    }
  }

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor="companion">Companions</FieldLabel>
      <div className="flex gap-2">
        <Input
          id="companion"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setError('');
          }}
          onKeyDown={onKeyDown}
          placeholder="Add by username, e.g. @alice"
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          className="max-w-xs"
        />
        <Button type="button" variant="secondary" onClick={() => void add()} disabled={busy || !query.trim()}>
          {busy ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />}
          Add
        </Button>
      </div>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <FieldDescription>Ask your friends for their username.</FieldDescription>
      )}
      {companions.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {companions.map((c) => (
            <li key={c.user_id} className="animate-in fade-in zoom-in-90 duration-200">
              <Badge variant="secondary" className="h-7 gap-1.5 pr-1 pl-2.5 text-sm">
                {c.display_name}
                <span className="text-muted-foreground">@{c.username}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="rounded-full"
                  aria-label={`Remove ${c.display_name}`}
                  onClick={() => onChange(companions.filter((x) => x.user_id !== c.user_id))}
                >
                  <XIcon />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
