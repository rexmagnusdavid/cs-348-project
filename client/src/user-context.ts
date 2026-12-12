import type { User } from '@trip-planner/shared';
import { createContext, useContext } from 'react';

interface UserContextValue {
  user: User;
  setUser: (user: User) => void;
}

/** The logged-in user. Provided by the logged-in layout in App.tsx. */
export const UserContext = createContext<UserContextValue | null>(null);

function useUserContext(): UserContextValue {
  const value = useContext(UserContext);
  if (!value) throw new Error('Only use this inside a logged-in page');
  return value;
}

/** The logged-in user (use inside logged-in pages only). */
export const useCurrentUser = (): User => useUserContext().user;

/** Replace the logged-in user's details, e.g. after changing the display name. */
export const useSetCurrentUser = (): ((user: User) => void) => useUserContext().setUser;
