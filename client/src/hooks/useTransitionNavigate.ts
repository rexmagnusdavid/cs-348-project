import { useNavigate } from 'react-router';
import { withViewTransition } from '@/lib/motion';

/** Like useNavigate(), but animates the page change with a View Transition. */
export function useTransitionNavigate() {
  const navigate = useNavigate();
  return (to: string) => withViewTransition(() => void navigate(to));
}
