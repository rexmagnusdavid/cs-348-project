// Catches errors thrown while rendering, so a bug shows a friendly message instead of a blank
// page. (React only supports this in class components.)
import { TriangleAlertIcon } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Something went wrong while rendering:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <Card className="w-full max-w-md animate-in fade-in zoom-in-95 duration-300">
          <CardHeader>
            <TriangleAlertIcon className="mb-2 size-8 text-destructive" />
            <CardTitle>Something went wrong</CardTitle>
            <CardDescription>
              This part of the app hit an unexpected error. Your saved trips are safe.
            </CardDescription>
          </CardHeader>
          {import.meta.env.DEV && (
            <CardContent>
              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">
                {error.message}
              </pre>
            </CardContent>
          )}
          <CardFooter className="mt-4 gap-2">
            <Button onClick={() => this.setState({ error: null })}>Try again</Button>
            {/* A full page load, in case the router itself is what broke. */}
            <Button variant="outline" asChild>
              <a href="/trips">Go to My Trips</a>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }
}
