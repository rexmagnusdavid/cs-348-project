// NavLink that animates the page change with the browser's View Transitions API.
// (React Router's own `viewTransition` option only works with its "data router" setup;
// this app uses <BrowserRouter>, so we start the transition ourselves.)
import type { MouseEvent } from 'react';
import { NavLink, type NavLinkProps } from 'react-router';
import { useTransitionNavigate } from '@/hooks/useTransitionNavigate';

export default function TransitionLink({ to, onClick, ...props }: NavLinkProps & { to: string }) {
  const navigateWithTransition = useTransitionNavigate();

  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    // Let the browser handle new-tab/window clicks (Ctrl/Cmd/Shift/middle-click) normally.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigateWithTransition(to);
  }

  return <NavLink to={to} onClick={handleClick} {...props} />;
}
