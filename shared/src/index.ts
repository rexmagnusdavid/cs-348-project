// Types shared by the server (what it returns) and the client (what it expects).
// This file contains types only, so nothing from it exists at runtime.

/** The logged-in user, as returned by /api/auth/*. */
export interface User {
  user_id: number;
  username: string;
  display_name: string;
}

/** Destination drop-down option. */
export interface Destination {
  destination_id: number;
  city: string;
  country: string;
}

/** Transport-mode drop-down option. */
export interface TransportMode {
  mode_id: number;
  name: string;
}

export interface Companion {
  user_id: number;
  username: string;
  display_name: string;
}

/** A trip as shown on the My Trips page. Dates are 'YYYY-MM-DD' strings. */
export interface Trip {
  trip_id: number;
  title: string;
  start_date: string;
  end_date: string;
  budget: number;
  actual_cost: number | null;
  notes: string;
  version: number;
  owner_id: number;
  owner_name: string;
  destination_id: number;
  city: string;
  country: string;
  mode_id: number;
  mode_name: string;
  companions: Companion[];
}

/** Request body for creating (POST) or updating (PUT, with `version`) a trip. */
export interface TripInput {
  title: string;
  destinationId: number;
  modeId: number;
  startDate: string;
  endDate: string;
  budget: number;
  actualCost: number | null;
  notes: string;
  companionIds: number[];
  version?: number;
}

export type ReportRole = 'all' | 'owned' | 'companion';

/** Query-string filters accepted by GET /api/report. Empty/missing = no filter. */
export interface ReportFilters {
  role: ReportRole;
  destinationId: string;
  modeId: string;
  startFrom: string;
  startTo: string;
  budgetMin: string;
  budgetMax: string;
}

export interface ReportTrip {
  trip_id: number;
  title: string;
  city: string;
  country: string;
  mode_name: string;
  start_date: string;
  end_date: string;
  days: number;
  budget: number;
  actual_cost: number | null;
  owner_name: string;
}

export interface ReportStats {
  trip_count: number;
  avg_days: number | null;
  total_budget: number | null;
  total_cost: number | null;
  avg_cost: number | null;
  avg_cost_per_day: number | null;
  over_budget_count: number;
}

export interface DestinationBreakdown {
  city: string;
  country: string;
  trip_count: number;
  avg_days: number;
  total_budget: number;
  total_cost: number | null;
  avg_cost: number | null;
  over_budget_count: number;
}

export interface ReportResponse {
  trips: ReportTrip[];
  stats: ReportStats;
  byDestination: DestinationBreakdown[];
}

export interface ApiError {
  error: string;
}
