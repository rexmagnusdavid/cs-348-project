// Date picker = shadcn Button + Popover + Calendar (the pattern from the shadcn/ui docs).
// Works with 'YYYY-MM-DD' strings like the API.
import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDate, fromISODate, toISODate } from '@/lib/dates';
import { cn } from '@/lib/utils';

interface Props {
  id?: string;
  value: string; // 'YYYY-MM-DD' or ''
  onChange: (value: string) => void;
  placeholder?: string;
  /** Dates before this one ('YYYY-MM-DD') can't be picked. */
  min?: string;
  invalid?: boolean;
}

export default function DatePicker({
  id,
  value,
  onChange,
  placeholder = 'Pick a date',
  min,
  invalid,
}: Props) {
  const [open, setOpen] = useState(false);
  const selected = fromISODate(value);
  const minDate = min ? fromISODate(min) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-invalid={invalid || undefined}
          className={cn('w-full justify-start font-normal', !value && 'text-muted-foreground')}
        >
          <CalendarIcon />
          {value ? formatDate(value) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={selected}
          defaultMonth={selected ?? minDate}
          disabled={minDate ? { before: minDate } : undefined}
          onSelect={(date) => {
            onChange(date ? toISODate(date) : '');
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
