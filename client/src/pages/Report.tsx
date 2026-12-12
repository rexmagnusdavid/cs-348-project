// Requirement 2 page: choose filters, then show matching trips + statistics.
import type { Destination, ReportFilters, ReportResponse, TransportMode } from '@trip-planner/shared';
import { Loader2Icon, RotateCcwIcon, SearchIcon } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import DatePicker from '@/components/DatePicker';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { formatDate } from '@/lib/dates';
import { stagger } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { photoCredit, useDestinationPhoto } from '@/lib/photos';
import { api, errorMessage, isOverBudget, money } from '../api.ts';
import DestinationPhoto from '../DestinationPhoto.tsx';

const EMPTY_FILTERS: ReportFilters = {
  role: 'all',
  destinationId: '',
  modeId: '',
  startFrom: '',
  startTo: '',
  budgetMin: '',
  budgetMax: '',
};

// Radix Select items can't have an empty value, so "any" stands for "no filter" in the UI.
const ANY = 'any';
const toSelect = (v: string) => (v === '' ? ANY : v);
const fromSelect = (v: string) => (v === ANY ? '' : v);

// The applied filters live in the URL (e.g. /report?modeId=1&startFrom=2026-01-01), so a
// filtered report can be bookmarked or shared, and Back/Forward step through earlier filters.
const ROLES: ReportFilters['role'][] = ['all', 'owned', 'companion'];

function filtersFromParams(params: URLSearchParams): ReportFilters {
  const role = params.get('role') as ReportFilters['role'] | null;
  return {
    role: role && ROLES.includes(role) ? role : 'all',
    destinationId: params.get('destinationId') ?? '',
    modeId: params.get('modeId') ?? '',
    startFrom: params.get('startFrom') ?? '',
    startTo: params.get('startTo') ?? '',
    budgetMin: params.get('budgetMin') ?? '',
    budgetMax: params.get('budgetMax') ?? '',
  };
}

/** Only the filters that are actually set ('all' trips is the default, so it's left out). */
function filtersToParams(f: ReportFilters): URLSearchParams {
  return new URLSearchParams(
    Object.entries(f).filter(([key, v]) => v !== '' && !(key === 'role' && v === 'all')),
  );
}

export default function Report() {
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = searchParams.toString(); // the filters the current results are for
  // `filters` is the form being edited; it's applied (copied into the URL) on "Run report".
  const [filters, setFilters] = useState<ReportFilters>(() => filtersFromParams(searchParams));
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [modes, setModes] = useState<TransportMode[]>([]);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [runId, setRunId] = useState(0); // bumps on each result, so the table rows re-animate

  const set = (field: keyof ReportFilters, value: string) => setFilters({ ...filters, [field]: value });

  const run = useCallback(async (f: ReportFilters) => {
    setError('');
    setLoading(true);
    try {
      setReport(await api<ReportResponse>(`/report?${filtersToParams(f).toString()}`));
      setRunId((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Filter drop-downs are populated from the database.
    Promise.all([api<Destination[]>('/destinations'), api<TransportMode[]>('/transport-modes')])
      .then(([d, m]) => {
        setDestinations(d);
        setModes(m);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  // Whenever the URL's filters change (Run report, Reset, Back/Forward, a bookmark), show
  // those filters in the form and fetch the matching report.
  useEffect(() => {
    const f = filtersFromParams(new URLSearchParams(applied));
    setFilters(f);
    void run(f);
  }, [applied, run]);

  function apply(f: ReportFilters) {
    const params = filtersToParams(f);
    if (params.toString() === applied)
      void run(f); // same filters: just refresh the numbers
    else setSearchParams(params);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    apply(filters);
  }

  function reset() {
    setFilters(EMPTY_FILTERS);
    apply(EMPTY_FILTERS);
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Trip Report</h1>
        <p className="text-sm text-muted-foreground">Filter your trips and see the totals.</p>
      </div>

      <Card>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FieldLabel htmlFor="role">Trips</FieldLabel>
              <Select value={filters.role} onValueChange={(v) => set('role', v)}>
                <SelectTrigger id="role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All my trips</SelectItem>
                  <SelectItem value="owned">Trips I own</SelectItem>
                  <SelectItem value="companion">Trips I&apos;m a companion on</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="destination">Destination</FieldLabel>
              <Select
                value={toSelect(filters.destinationId)}
                onValueChange={(v) => set('destinationId', fromSelect(v))}
              >
                <SelectTrigger id="destination" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any destination</SelectItem>
                  {destinations.map((d) => (
                    <SelectItem key={d.destination_id} value={String(d.destination_id)}>
                      {d.city}, {d.country}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="mode">Transport</FieldLabel>
              <Select value={toSelect(filters.modeId)} onValueChange={(v) => set('modeId', fromSelect(v))}>
                <SelectTrigger id="mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any transport</SelectItem>
                  {modes.map((m) => (
                    <SelectItem key={m.mode_id} value={String(m.mode_id)}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="budgetMin">Budget range ($)</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="budgetMin"
                  type="number"
                  min="0"
                  placeholder="Min"
                  value={filters.budgetMin}
                  onChange={(e) => set('budgetMin', e.target.value)}
                />
                <span className="text-muted-foreground">–</span>
                <Input
                  aria-label="Budget max"
                  type="number"
                  min="0"
                  placeholder="Max"
                  value={filters.budgetMax}
                  onChange={(e) => set('budgetMax', e.target.value)}
                />
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="startFrom">Start date from</FieldLabel>
              <DatePicker
                id="startFrom"
                value={filters.startFrom}
                onChange={(v) => set('startFrom', v)}
                placeholder="Any"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="startTo">Start date to</FieldLabel>
              <DatePicker
                id="startTo"
                value={filters.startTo}
                onChange={(v) => set('startTo', v)}
                min={filters.startFrom}
                placeholder="Any"
              />
            </Field>
            <div className="flex items-end gap-2 sm:col-span-2">
              <Button type="submit" disabled={loading}>
                {loading ? <Loader2Icon className="animate-spin" /> : <SearchIcon />}
                Run report
              </Button>
              <Button type="button" variant="outline" onClick={reset}>
                <RotateCcwIcon />
                Reset
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ErrorAlert message={error} />
      {report ? (
        <ReportResults report={report} runId={runId} loading={loading} />
      ) : (
        !error && <Skeleton className="h-64 w-full" />
      )}
    </section>
  );
}

function ReportResults({
  report,
  runId,
  loading,
}: {
  report: ReportResponse;
  runId: number;
  loading: boolean;
}) {
  const s = report.stats;
  return (
    // While a new report loads, keep the old results visible but dimmed (no flash of empty content).
    <div
      className={cn('space-y-6 transition-opacity duration-200', loading && 'pointer-events-none opacity-50')}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Trips" value={s.trip_count} format={whole} />
        <Stat label="Avg length" value={s.avg_days} format={(n) => `${n.toFixed(1)} days`} />
        <Stat label="Total budget" value={s.total_budget} format={money} />
        <Stat label="Total spent" value={s.total_cost} format={money} />
        <Stat label="Avg cost / trip" value={s.avg_cost} format={money} />
        <Stat label="Avg cost / day" value={s.avg_cost_per_day} format={money} />
        <Stat
          label="Over budget"
          value={s.over_budget_count}
          format={whole}
          danger={s.over_budget_count > 0}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Matching trips</CardTitle>
          <CardDescription>Actual costs above the budget are shown in red.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Trip</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead>Transport</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead className="text-right">Days</TableHead>
                <TableHead className="text-right">Budget</TableHead>
                <TableHead className="text-right">Actual</TableHead>
                <TableHead>Owner</TableHead>
              </TableRow>
            </TableHeader>
            {/* key={runId}: new results re-mount the rows so they fade in again */}
            <TableBody key={runId}>
              {report.trips.map((t, i) => (
                <TableRow
                  key={t.trip_id}
                  className="animate-in fade-in slide-in-from-top-1 duration-300 fill-mode-both"
                  style={stagger(i, 30)}
                >
                  <TableCell className="font-medium">{t.title}</TableCell>
                  <TableCell>
                    <DestinationCell place={t} />
                  </TableCell>
                  <TableCell>{t.mode_name}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDate(t.start_date)} – {formatDate(t.end_date)}
                  </TableCell>
                  <TableCell className="text-right">{t.days}</TableCell>
                  <TableCell className="text-right">{money(t.budget)}</TableCell>
                  <TableCell className={cn('text-right', isOverBudget(t) && 'font-medium text-destructive')}>
                    {money(t.actual_cost)}
                  </TableCell>
                  <TableCell>{t.owner_name}</TableCell>
                </TableRow>
              ))}
              {report.trips.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                    No trips match these filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {report.byDestination.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>By destination</CardTitle>
            <CardDescription>The same trips, grouped by where they went.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Destination</TableHead>
                  <TableHead className="text-right">Trips</TableHead>
                  <TableHead className="text-right">Avg days</TableHead>
                  <TableHead className="text-right">Total budget</TableHead>
                  <TableHead className="text-right">Total spent</TableHead>
                  <TableHead className="text-right">Avg cost / trip</TableHead>
                  <TableHead className="text-right">Over budget</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody key={runId}>
                {report.byDestination.map((d, i) => (
                  <TableRow
                    key={`${d.city}-${d.country}`}
                    className="animate-in fade-in slide-in-from-top-1 duration-300 fill-mode-both"
                    style={stagger(i, 30)}
                  >
                    <TableCell>
                      <DestinationCell place={d} />
                    </TableCell>
                    <TableCell className="text-right">{d.trip_count}</TableCell>
                    <TableCell className="text-right">{d.avg_days}</TableCell>
                    <TableCell className="text-right">{money(d.total_budget)}</TableCell>
                    <TableCell className="text-right">{money(d.total_cost)}</TableCell>
                    <TableCell className="text-right">{money(d.avg_cost)}</TableCell>
                    <TableCell className={cn('text-right', d.over_budget_count > 0 && 'text-destructive')}>
                      {d.over_budget_count}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Thumbnail + "City, Country"; hovering the photo shows its credit. */
function DestinationCell({ place }: { place: { city: string; country: string } }) {
  const photo = useDestinationPhoto(place.city);
  const thumbnail = <DestinationPhoto city={place.city} className="h-9 w-14 rounded-md text-sm" />;
  return (
    <div className="flex items-center gap-3">
      {photo ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{thumbnail}</span>
          </TooltipTrigger>
          <TooltipContent>{photoCredit(photo)}</TooltipContent>
        </Tooltip>
      ) : (
        thumbnail
      )}
      <span>
        {place.city}, <span className="text-muted-foreground">{place.country}</span>
      </span>
    </div>
  );
}

const whole = (n: number) => Math.round(n).toLocaleString('en-US');

/** A statistic tile whose number counts up/down smoothly when it changes. */
function Stat({
  label,
  value,
  format,
  danger,
}: {
  label: string;
  value: number | null;
  format: (n: number) => string;
  danger?: boolean;
}) {
  const shown = useAnimatedNumber(value);
  return (
    <Card size="sm" className="gap-1">
      <CardContent>
        <div
          className={cn('text-xl font-semibold tracking-tight tabular-nums', danger && 'text-destructive')}
        >
          {shown === null ? '—' : format(shown)}
        </div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );
}
