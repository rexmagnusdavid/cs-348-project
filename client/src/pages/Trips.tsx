// Requirement 1 page: the user's trips as cards. Clicking a card (or "+ New trip") opens
// TripModal on top of this page via a nested route (/trips/:tripId, /trips/new).
import type { Destination, TransportMode, Trip } from '@trip-planner/shared';
import { PlusIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, toISODate } from '@/lib/dates';
import { stagger } from '@/lib/motion';
import { api, errorMessage } from '../api.ts';
import DestinationPhoto from '../DestinationPhoto.tsx';

/** Drop-down data loaded from the database. */
export interface Lookups {
  destinations: Destination[];
  modes: TransportMode[];
}

/** Shared with the pop-up (TripModal) through <Outlet context>. */
export interface TripsContext {
  trips: Trip[];
  loaded: boolean;
  lookups: Lookups | null;
  reload: () => Promise<void>;
}

export default function Trips() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setTrips(await api<Trip[]>('/trips'));
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void reload();
    // Build the form's drop-downs from the database (not hard-coded).
    Promise.all([api<Destination[]>('/destinations'), api<TransportMode[]>('/transport-modes')])
      .then(([destinations, modes]) => setLookups({ destinations, modes }))
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [reload]);

  // Upcoming = hasn't ended yet (soonest first). Past = already ended (most recent first).
  const today = toISODate(new Date());
  const upcoming = trips
    .filter((t) => t.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const past = trips
    .filter((t) => t.end_date < today)
    .sort((a, b) => b.start_date.localeCompare(a.start_date));
  const context: TripsContext = { trips, loaded, lookups, reload };

  return (
    <section className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Trips</h1>
          <p className="text-sm text-muted-foreground">Trips you own or are a companion on.</p>
        </div>
        <Button asChild>
          <Link to="/trips/new">
            <PlusIcon />
            New trip
          </Link>
        </Button>
      </div>

      <ErrorAlert message={error} />

      {!loaded && !error && <TripGridSkeleton />}
      {loaded && trips.length === 0 && (
        <Card className="animate-in items-center py-12 text-center fade-in duration-500">
          <CardHeader className="w-full">
            <CardTitle>No trips yet</CardTitle>
            <CardDescription>Click &quot;New trip&quot; to plan your first one.</CardDescription>
          </CardHeader>
        </Card>
      )}
      {upcoming.length > 0 && <TripGrid title="Upcoming" trips={upcoming} />}
      {past.length > 0 && <TripGrid title="Past trips" trips={past} />}

      {/* The pop-up for /trips/new and /trips/:tripId renders here. */}
      <Outlet context={context} />
    </section>
  );
}

function TripGrid({ title, trips }: { title: string; trips: Trip[] }) {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-medium">
        {title} <span className="text-muted-foreground">({trips.length})</span>
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {trips.map((t, i) => (
          <TripCard key={t.trip_id} trip={t} index={i} />
        ))}
      </div>
    </div>
  );
}

/** Minimal card: photo, title, place and dates. Everything else is in the pop-up (TripModal). */
function TripCard({ trip: t, index }: { trip: Trip; index: number }) {
  return (
    <Link
      to={`/trips/${t.trip_id}`}
      // Entrance: fade up, one card after another (`stagger` sets the delay).
      className="group animate-in rounded-xl fade-in slide-in-from-bottom-3 duration-500 ease-out fill-mode-both outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={stagger(index)}
    >
      <Card className="h-full gap-0 overflow-hidden pt-0 transition duration-300 ease-out group-hover:-translate-y-1 group-hover:shadow-xl group-hover:ring-primary/60 group-active:translate-y-0 group-active:scale-[0.98] group-active:duration-100">
        <DestinationPhoto
          city={t.city}
          className="aspect-video w-full"
          imgClassName="duration-700 group-hover:scale-105"
        />
        <CardHeader className="pt-4">
          <CardTitle className="truncate">{t.title}</CardTitle>
          <CardDescription className="truncate">
            {t.city}, {t.country}
          </CardDescription>
          <CardDescription>
            {formatDate(t.start_date)} – {formatDate(t.end_date)}
          </CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}

function TripGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-60 rounded-xl" />
      ))}
    </div>
  );
}
