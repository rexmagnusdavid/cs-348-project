import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">There&apos;s nothing at this address.</p>
      <Button asChild>
        <Link to="/trips">Go to My Trips</Link>
      </Button>
    </div>
  );
}
