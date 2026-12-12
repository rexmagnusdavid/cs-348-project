import { cn } from '@/lib/utils';
import { APP_NAME, LOGO_SRC } from './config.ts';

/** App logo + name. Change both in src/config.ts. */
interface Props {
  size?: number;
  className?: string;
  /** Show only the logo image on narrow (phone) screens. */
  compact?: boolean;
}

export default function Logo({ size = 32, className, compact }: Props) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2.5 font-semibold tracking-tight whitespace-nowrap',
        className,
      )}
    >
      <img src={LOGO_SRC} alt="" width={size} height={size} className="rounded-lg" />
      <span className={cn(compact && 'hidden sm:inline')}>{APP_NAME}</span>
    </span>
  );
}
