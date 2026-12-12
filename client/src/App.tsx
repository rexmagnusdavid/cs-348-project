// Page routing. Each page has its own URL:
//   /login, /signup            public
//   /trips, /trips/new,        logged-in only (the last two open a pop-up over the trip cards)
//   /trips/:tripId
//   /report, /account          logged-in only
import type { User } from '@trip-planner/shared';
import { LogOutIcon, UserIcon } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import ErrorBoundary from '@/components/ErrorBoundary';
import TransitionLink from '@/components/TransitionLink';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useTransitionNavigate } from '@/hooks/useTransitionNavigate';
import { withViewTransition } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { api, setUnauthorizedHandler } from './api.ts';
import Logo from './Logo.tsx';
import Login from './pages/Login.tsx';
import Trips from './pages/Trips.tsx';

// Code splitting: these pages are downloaded the first time they're needed, which keeps the
// initial download small. Login and My Trips (the first pages people see) stay in the main bundle.
const loadAccount = () => import('./pages/Account.tsx');
const loadNotFound = () => import('./pages/NotFound.tsx');
const loadReport = () => import('./pages/Report.tsx');
const loadTripModal = () => import('./pages/TripModal.tsx');
const Account = lazy(loadAccount);
const NotFound = lazy(loadNotFound);
const Report = lazy(loadReport);
const TripModal = lazy(loadTripModal);

/** Shown for the split second while a page's code downloads. */
function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
import { UserContext } from './user-context.ts';

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = still loading

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null)); // session expired -> protected pages redirect to /login
    api<User | null>('/auth/me')
      .then(setUser)
      .catch(() => setUser(null));
  }, []);

  if (user === undefined) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnly
              user={user}
              page={<Login key="login" mode="login" onLogin={(u) => withViewTransition(() => setUser(u))} />}
            />
          }
        />
        <Route
          path="/signup"
          element={
            <PublicOnly
              user={user}
              page={
                <Login key="register" mode="register" onLogin={(u) => withViewTransition(() => setUser(u))} />
              }
            />
          }
        />

        <Route element={<RequireLogin user={user} setUser={setUser} />}>
          <Route index element={<Navigate to="/trips" replace />} />
          <Route path="trips" element={<Trips />}>
            <Route path="new" element={<LazyTripModal />} />
            <Route path=":tripId" element={<LazyTripModal />} />
          </Route>
          <Route path="report" element={<Report />} />
          <Route path="account" element={<Account />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

/** Login/sign-up pages: if already logged in, go to where the user was headed (default /trips). */
function PublicOnly({ user, page }: { user: User | null; page: ReactElement }) {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/trips';
  return user ? <Navigate to={from} replace /> : page;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Wraps every logged-in page: redirects to /login if needed, and renders the header. */
function RequireLogin({ user, setUser }: { user: User | null; setUser: (user: User | null) => void }) {
  const location = useLocation();
  const navigateWithTransition = useTransitionNavigate();
  const loggingOut = useRef(false);

  // Once logged in, quietly download the other pages' code in the background, so the first
  // click on Report, Account, or a trip card doesn't wait for a download.
  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => void Promise.all([loadReport(), loadAccount(), loadTripModal()]), 800);
    return () => clearTimeout(timer);
  }, [user]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    // Crossfade from the app back to the login page.
    loggingOut.current = true; // see the redirect below
    withViewTransition(() => setUser(null));
  }, [setUser]);

  if (!user) {
    // Remember the page so we can come back to it after logging in, unless the user just
    // logged out on purpose (then the next login starts at My Trips).
    return (
      <Navigate to="/login" replace state={loggingOut.current ? undefined : { from: location.pathname }} />
    );
  }

  return (
    <UserContext.Provider value={{ user, setUser }}>
      <div className="min-h-screen">
        <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
            <TransitionLink to="/trips" className="flex items-center text-lg">
              <Logo size={28} compact />
            </TransitionLink>
            <nav className="flex items-center gap-1">
              <HeaderLink to="/trips">My Trips</HeaderLink>
              <HeaderLink to="/report">Report</HeaderLink>
            </nav>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="ml-auto h-9 gap-2 px-2" aria-label="Account menu">
                  <Avatar className="size-7">
                    <AvatarFallback className="text-xs">{initials(user.display_name)}</AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:inline">{user.display_name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="font-medium text-foreground">{user.display_name}</div>
                  <div className="text-xs font-normal text-muted-foreground">@{user.username}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigateWithTransition('/account')}>
                  <UserIcon />
                  Account
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void logout()}>
                  <LogOutIcon />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          {/* key: switching to another section (trips/report/account) clears a previous error.
              Only the first path segment, so opening a trip pop-up doesn't rebuild the page. */}
          <ErrorBoundary key={location.pathname.split('/')[1]}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </UserContext.Provider>
  );
}

/**
 * Nav button. The active one gets a highlight pill with a shared view-transition-name, so on
 * navigation the browser animates the pill sliding from the old tab to the new one.
 */
function HeaderLink({ to, children }: { to: string; children: string }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      asChild
      className="relative hover:bg-transparent dark:hover:bg-transparent"
    >
      <TransitionLink to={to} className="text-muted-foreground transition-colors hover:text-foreground">
        {({ isActive }) => (
          <>
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-md bg-muted"
                style={{ viewTransitionName: 'nav-indicator' }}
              />
            )}
            {/* Its own view-transition layer keeps the label drawn above the sliding pill. */}
            <span
              className={cn('relative', isActive && 'text-foreground')}
              style={{ viewTransitionName: `nav-label-${to.replace(/\W/g, '')}` }}
            >
              {children}
            </span>
          </>
        )}
      </TransitionLink>
    </Button>
  );
}

/** The trip pop-up; while its code loads, show nothing (the cards stay visible underneath). */
function LazyTripModal() {
  return (
    <Suspense fallback={null}>
      <TripModal />
    </Suspense>
  );
}
