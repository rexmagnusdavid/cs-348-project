// Pop-up (shadcn Dialog) over the My Trips page.
//   /trips/new      -> empty form (insert)
//   /trips/:tripId  -> trip details, with Edit (update) and Delete buttons
import type { Trip } from '@trip-planner/shared';
import { PencilIcon, Trash2Icon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import { toast } from 'sonner';
import ErrorAlert from '@/components/ErrorAlert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, tripDays } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { photoCredit, useDestinationPhoto } from '@/lib/photos';
import { api, errorMessage, isOverBudget, money } from '../api.ts';
import DestinationPhoto from '../DestinationPhoto.tsx';
import { useCurrentUser } from '../user-context.ts';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import TripForm from './TripForm.tsx';
import type { TripsContext } from './Trips.tsx';

/** Dialog that is always open while its route is active; closing it navigates back to /trips. */
function RouteDialog({
  onClose,
  className,
  overPhoto = false,
  children,
}: {
  onClose: () => void;
  className?: string;
  /** The dialog starts with a photo: give the close button a dark backdrop so it's visible. */
  overPhoto?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn('max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-2xl', className)}
        closeButtonClassName={
          overPhoto
            ? 'top-3 right-3 size-9 rounded-full bg-black/55 text-white shadow-md ring-1 ring-white/25 backdrop-blur-sm hover:bg-black/75 hover:text-white dark:hover:bg-black/75 [&_svg]:size-5'
            : undefined
        }
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

export default function TripModal() {
  const { tripId } = useParams();
  const context = useOutletContext<TripsContext>();
  const { trips, loaded, lookups, reload } = context;
  const navigate = useNavigate();
  const close = () => void navigate('/trips');
  const discard = useDiscardGuard(); // confirm before closing the new-trip form with edits

  const trip = tripId === undefined ? null : trips.find((t) => t.trip_id === Number(tripId));

  if (!lookups || (trip === undefined && !loaded)) {
    return (
      <RouteDialog onClose={close}>
        <DialogTitle className="sr-only">Loading</DialogTitle>
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-6 w-1/2" />
      </RouteDialog>
    );
  }
  if (trip === undefined) {
    return (
      <RouteDialog onClose={close} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Trip not found</DialogTitle>
          <DialogDescription>It may have been deleted, or you aren&apos;t on this trip.</DialogDescription>
        </DialogHeader>
      </RouteDialog>
    );
  }

  // New trip: just the form. After saving, show the new trip's details.
  if (trip === null) {
    return (
      <RouteDialog onClose={() => discard.guard(close)}>
        {discard.confirmDialog}
        <DialogHeader>
          <DialogTitle>New trip</DialogTitle>
          <DialogDescription>Where are you going?</DialogDescription>
        </DialogHeader>
        <TripForm
          trip={null}
          lookups={lookups}
          onCancel={() => discard.guard(close)}
          onDirtyChange={discard.setDirty}
          onSaved={async (saved) => {
            await reload();
            toast.success(`Added "${saved.title}"`);
            void navigate(`/trips/${saved.trip_id}`, { replace: true });
          }}
        />
      </RouteDialog>
    );
  }

  // key: start fresh (not in edit mode) whenever a different trip is opened
  return <TripDetails key={trip.trip_id} trip={trip} context={context} onClose={close} />;
}

function TripDetails({ trip, context, onClose }: { trip: Trip; context: TripsContext; onClose: () => void }) {
  const user = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const discard = useDiscardGuard(); // confirm before leaving the edit form with unsaved edits
  const isOwner = trip.owner_id === user.user_id;
  const photo = useDestinationPhoto(trip.city);

  async function remove() {
    try {
      await api(`/trips/${trip.trip_id}`, { method: 'DELETE' });
      await context.reload();
      toast.success(`Deleted "${trip.title}"`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (editing && context.lookups) {
    return (
      <RouteDialog onClose={() => discard.guard(onClose)}>
        {discard.confirmDialog}
        <DialogHeader>
          <DialogTitle>Edit trip</DialogTitle>
          <DialogDescription>{trip.title}</DialogDescription>
        </DialogHeader>
        <TripForm
          trip={trip}
          lookups={context.lookups}
          onCancel={() => discard.guard(() => setEditing(false))}
          onDirtyChange={discard.setDirty}
          onSaved={async (saved) => {
            await context.reload();
            toast.success(`Saved "${saved.title}"`);
            setEditing(false);
          }}
        />
      </RouteDialog>
    );
  }

  return (
    <RouteDialog onClose={onClose} className="gap-0 p-0" overPhoto>
      <figure className="relative">
        <DestinationPhoto city={trip.city} className="h-64 w-full" />
        {photo && (
          <figcaption className="bg-muted px-6 py-1.5 text-xs">
            <a
              href={photo.pageUrl ?? undefined}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground hover:underline"
            >
              {photoCredit(photo)}
            </a>
          </figcaption>
        )}
      </figure>

      <div className="animate-in space-y-5 p-6 fade-in duration-300">
        <DialogHeader>
          <DialogTitle className="text-2xl">{trip.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            {trip.city}, {trip.country}
            <Badge variant="secondary">{trip.mode_name}</Badge>
            {isOverBudget(trip) && <Badge variant="destructive">Over budget</Badge>}
          </DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Dates</dt>
          <dd>
            {formatDate(trip.start_date)} – {formatDate(trip.end_date)} ({tripDays(trip)} days)
          </dd>
          <dt className="text-muted-foreground">Budget</dt>
          <dd>{money(trip.budget)}</dd>
          <dt className="text-muted-foreground">Actual cost</dt>
          <dd className={cn(isOverBudget(trip) && 'font-medium text-destructive')}>
            {trip.actual_cost === null ? 'Not yet (upcoming)' : money(trip.actual_cost)}
            {isOverBudget(trip) && ` (${money(trip.actual_cost! - trip.budget)} over budget)`}
          </dd>
          <dt className="text-muted-foreground">Owner</dt>
          <dd>
            <Badge variant="outline">{trip.owner_name}</Badge>
          </dd>
          <dt className="text-muted-foreground">Companions</dt>
          <dd className="flex flex-wrap gap-1.5">
            {trip.companions.length === 0
              ? 'None'
              : trip.companions.map((c) => (
                  <Badge key={c.user_id} variant="outline">
                    {c.display_name}
                  </Badge>
                ))}
          </dd>
          {trip.notes && (
            <>
              <dt className="text-muted-foreground">Notes</dt>
              <dd className="whitespace-pre-wrap">{trip.notes}</dd>
            </>
          )}
        </dl>

        <ErrorAlert message={error} />

        <div className="flex flex-wrap items-center gap-2 border-t pt-5">
          <Button onClick={() => setEditing(true)}>
            <PencilIcon />
            Edit
          </Button>
          {isOwner ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">
                  <Trash2Icon />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete &quot;{trip.title}&quot;?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the trip for you and all its companions. It can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void remove()}>
                    Delete trip
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <span className="text-xs text-muted-foreground">Only the owner can delete this trip.</span>
          )}
        </div>
      </div>
    </RouteDialog>
  );
}
