import React from "react";
import { format, parseISO } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";

interface DateSelectProps {
  value: string; // "YYYY-MM-DD"
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  isFilter?: boolean;
  // Optional: dates ("YYYY-MM-DD") that get a small dot in the calendar (e.g. days that have records)
  markedDates?: string[];
  // Optional: called with the month being viewed (also when the calendar opens) so the parent can load its marks
  onMonthChange?: (month: Date) => void;
}

const DateSelect: React.FC<DateSelectProps> = ({
  value,
  onChange,
  placeholder = "Select date",
  className = "",
  disabled = false,
  isFilter = false,
  markedDates,
  onMonthChange,
}) => {
  const selectedDate = (() => {
    if (!value) return undefined;
    const date = parseISO(value);
    return isNaN(date.getTime()) ? undefined : date;
  })();


  const handleSelect = (date: Date | undefined) => {
    if (date) {
      // Format to YYYY-MM-DD
      const formatted = format(date, "yyyy-MM-dd");
      onChange(formatted);
    } else {
      onChange("");
    }
  };

  const markedSet = React.useMemo(() => new Set(markedDates || []), [markedDates]);
  const hasMarks = markedDates !== undefined;

  return (
    <Popover onOpenChange={(open) => open && onMonthChange?.(selectedDate || new Date())}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex items-center justify-between w-full h-[38px] px-3 bg-secondary border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed select-none transition-colors",
            className
          )}
        >
          <span className={cn(!value && !isFilter && "text-muted-foreground")}>
            {selectedDate ? format(selectedDate, "PPP") : placeholder}
          </span>
          <CalendarIcon className="w-4 h-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0 bg-popover border border-border rounded-lg shadow-lg z-50" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={handleSelect}
          defaultMonth={selectedDate}
          onMonthChange={onMonthChange}
          {...(hasMarks && {
            modifiers: { hasData: (d: Date) => markedSet.has(format(d, "yyyy-MM-dd")) },
            modifiersClassNames: {
              hasData:
                "relative after:content-[''] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:h-1 after:w-1 after:rounded-full after:bg-primary aria-selected:after:bg-primary-foreground",
            },
          })}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
};

export default DateSelect;
