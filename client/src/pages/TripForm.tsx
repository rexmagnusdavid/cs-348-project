// Add / edit form. The destination and transport drop-downs are rendered from `lookups`,
// which Trips.tsx loaded from the API. Companions are added by username (CompanionPicker).
import type { Companion, Trip, TripInput } from '@trip-planner/shared';
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import DatePicker from '@/components/DatePicker';
import ErrorAlert from '@/components/ErrorAlert';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { photoCredit, useDestinationPhoto } from '@/lib/photos';
import { api, ApiRequestError, errorMessage } from '../api.ts';
import DestinationPhoto from '../DestinationPhoto.tsx';
import CompanionPicker from './CompanionPicker.tsx';
import type { Lookups } from './Trips.tsx';

/** Form fields are kept as strings (that's what inputs give us) and converted on submit. */
interface FormState {
  title: string;
  destinationId: string;
  modeId: string;
  startDate: string;
  endDate: string;
  budget: string;
  actualCost: string;
  notes: string;
  companions: Companion[];
}

function toFormState(trip: Trip | null): FormState {
  return {
    title: trip?.title ?? '',
    destinationId: trip ? String(trip.destination_id) : '',
    modeId: trip ? String(trip.mode_id) : '',
    startDate: trip?.start_date ?? '',
    endDate: trip?.end_date ?? '',
    budget: trip ? String(trip.budget) : '',
    actualCost: trip?.actual_cost == null ? '' : String(trip.actual_cost),
    notes: trip?.notes ?? '',
    companions: trip?.companions ?? [],
  };
}

function toTripInput({ companions, ...form }: FormState): TripInput {
  return {
    ...form,
    companionIds: companions.map((c) => c.user_id),
    destinationId: Number(form.destinationId),
    modeId: Number(form.modeId),
    budget: Number(form.budget),
    actualCost: form.actualCost === '' ? null : Number(form.actualCost),
  };
}

const FIELD_LABELS: Record<keyof FormState, string> = {
  title: 'Title',
  destinationId: 'Destination',
  modeId: 'Transport',
  startDate: 'Start date',
  endDate: 'End date',
  budget: 'Budget',
  actualCost: 'Actual cost',
  notes: 'Notes',
  companions: 'Companions',
};

/** Names of the fields that differ between two versions of the form. */
function changedFields(before: FormState, after: FormState): string[] {
  return (Object.keys(FIELD_LABELS) as (keyof FormState)[])
    .filter((key) =>
      key === 'companions'
        ? before.companions.map((c) => c.user_id).join() !== after.companions.map((c) => c.user_id).join()
        : before[key] !== after[key],
    )
    .map((key) => FIELD_LABELS[key]);
}

/** Checks the fields the browser can't check by itself (selects and date pickers). */
function missingField(form: FormState): string | null {
  if (!form.destinationId) return 'Choose a destination';
  if (!form.modeId) return 'Choose a transport mode';
  if (!form.startDate) return 'Choose a start date';
  if (!form.endDate) return 'Choose an end date';
  return null;
}

interface Props {
  trip: Trip | null; // null = new trip
  lookups: Lookups;
  onSaved: (saved: Trip) => void | Promise<void>;
  onCancel: () => void;
  /** Told whether the form has unsaved edits (used to confirm before closing). */
  onDirtyChange?: (dirty: boolean) => void;
}

export default function TripForm({ trip, lookups, onSaved, onCancel, onDirtyChange }: Props) {
  const [form, setForm] = useState<FormState>(() => toFormState(trip));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Optimistic locking: the version of the trip these edits are based on. The server rejects
  // the save (409) if someone else saved a newer version in the meantime.
  const [base, setBase] = useState(trip);
  // When a save is rejected, the latest version from the server (shown in a conflict notice).
  const [conflict, setConflict] = useState<Trip | null>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The notice appears at the bottom of a long form; make sure it's on screen.
    if (conflict) conflictRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [conflict]);

  // Unsaved edits = the form differs from what it was loaded with.
  const loaded = useRef(toFormState(trip));
  const dirty = JSON.stringify(form) !== JSON.stringify(loaded.current);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  // Any edit clears the previous error message.
  const change = (next: FormState) => {
    setForm(next);
    setError('');
  };
  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    change({ ...form, [field]: value });
  const onText =
    (field: 'title' | 'budget' | 'actualCost' | 'notes') =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(field, e.target.value);

  // Photo of the destination currently picked in the drop-down.
  const selectedDestination = lookups.destinations.find(
    (d) => String(d.destination_id) === form.destinationId,
  );
  const photo = useDestinationPhoto(selectedDestination?.city ?? '');

  async function save(version = base?.version) {
    const missing = missingField(form);
    setError(missing ?? '');
    if (missing) return;
    setBusy(true);
    try {
      const body = toTripInput(form);
      const saved = trip
        ? await api<Trip>(`/trips/${trip.trip_id}`, { method: 'PUT', body: { ...body, version } })
        : await api<Trip>('/trips', { method: 'POST', body });
      loaded.current = form; // saved, so nothing is unsaved anymore
      onDirtyChange?.(false);
      await onSaved(saved);
    } catch (err) {
      if (trip && err instanceof ApiRequestError && err.status === 409) {
        await showConflict(trip.trip_id);
      } else {
        setError(errorMessage(err));
      }
      setBusy(false);
    }
  }

  /** Someone else saved first: fetch their version so the user can choose what to keep. */
  async function showConflict(tripId: number) {
    try {
      setConflict(await api<Trip>(`/trips/${tripId}`));
    } catch {
      setError('This trip was deleted, or you were removed from it, while you were editing.');
    }
  }

  function loadTheirVersion(latest: Trip) {
    const theirs = toFormState(latest);
    loaded.current = theirs;
    setForm(theirs);
    setBase(latest);
    setConflict(null);
    setError('');
  }

  function keepMine(latest: Trip) {
    setConflict(null);
    setBase(latest);
    void save(latest.version); // deliberately overwrite their version with these edits
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save();
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="animate-in space-y-5 fade-in duration-300">
      {selectedDestination && (
        <figure
          // A new destination re-mounts the figure, so its photo fades in fresh.
          key={selectedDestination.destination_id}
          className="animate-in overflow-hidden rounded-lg border fade-in duration-500"
        >
          <DestinationPhoto city={selectedDestination.city} className="h-40 w-full" />
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2 bg-muted px-3 py-1.5 text-xs">
            <span className="font-medium text-foreground">
              {selectedDestination.city}, {selectedDestination.country}
            </span>
            {photo && (
              <a
                href={photo.pageUrl ?? undefined}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:underline"
              >
                {photoCredit(photo)}
              </a>
            )}
          </figcaption>
        </figure>
      )}

      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="title">Title</FieldLabel>
          <Input id="title" value={form.title} onChange={onText('title')} maxLength={100} required />
        </Field>

        <Field>
          <FieldLabel htmlFor="destination">Destination</FieldLabel>
          <Select value={form.destinationId} onValueChange={(v) => set('destinationId', v)}>
            <SelectTrigger id="destination" className="w-full">
              <SelectValue placeholder="Choose a destination" />
            </SelectTrigger>
            <SelectContent>
              {lookups.destinations.map((d) => (
                <SelectItem key={d.destination_id} value={String(d.destination_id)}>
                  {d.city}, {d.country}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="mode">Transport</FieldLabel>
          <Select value={form.modeId} onValueChange={(v) => set('modeId', v)}>
            <SelectTrigger id="mode" className="w-full">
              <SelectValue placeholder="Choose transport" />
            </SelectTrigger>
            <SelectContent>
              {lookups.modes.map((m) => (
                <SelectItem key={m.mode_id} value={String(m.mode_id)}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="startDate">Start date</FieldLabel>
          <DatePicker
            id="startDate"
            value={form.startDate}
            onChange={(v) =>
              // Keep the end date valid when the start date moves past it.
              change({ ...form, startDate: v, endDate: form.endDate && form.endDate < v ? v : form.endDate })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="endDate">End date</FieldLabel>
          <DatePicker
            id="endDate"
            value={form.endDate}
            onChange={(v) => set('endDate', v)}
            min={form.startDate}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="budget">Budget ($)</FieldLabel>
          <Input
            id="budget"
            type="number"
            min="0"
            step="0.01"
            value={form.budget}
            onChange={onText('budget')}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="actualCost">Actual cost ($)</FieldLabel>
          <Input
            id="actualCost"
            type="number"
            min="0"
            step="0.01"
            value={form.actualCost}
            onChange={onText('actualCost')}
            placeholder="Leave blank if upcoming"
          />
        </Field>

        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="notes">Notes</FieldLabel>
          <Textarea id="notes" value={form.notes} onChange={onText('notes')} rows={2} />
        </Field>
      </FieldGroup>

      <CompanionPicker
        companions={form.companions}
        onChange={(companions) => set('companions', companions)}
        ownerId={trip?.owner_id ?? null}
      />

      {conflict && base && (
        <Alert
          ref={conflictRef}
          className="animate-in border-amber-500/40 fade-in slide-in-from-bottom-1 duration-300"
        >
          <TriangleAlertIcon className="text-amber-500" />
          <AlertTitle>Someone else changed this trip while you were editing</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              They changed:{' '}
              {changedFields(toFormState(base), toFormState(conflict)).join(', ') || 'nothing visible'}. Your
              edits haven&apos;t been saved yet.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => loadTheirVersion(conflict)}>
                Load their version
              </Button>
              <Button type="button" size="sm" variant="destructive" onClick={() => keepMine(conflict)}>
                Save mine over theirs
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <ErrorAlert message={error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || conflict !== null}>
          {busy && <Loader2Icon className="animate-spin" />}
          {trip ? 'Save changes' : 'Add trip'}
        </Button>
      </DialogFooter>
    </form>
  );
}
