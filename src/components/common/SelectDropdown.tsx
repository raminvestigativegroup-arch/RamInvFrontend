import React, { useState } from "react";
import { Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface SelectDropdownOption {
  value: string;
  label: string;
}

interface SelectDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectDropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  // Adds a search box at the top of the list that filters options by label as you type
  searchable?: boolean;
  searchPlaceholder?: string;
  variant?: "success" | "warning" | "info" | "destructive" | "inactive" | "default";
}

const dropdownVariants = {
  default: "bg-secondary border-border text-foreground",
  success: "bg-success/10 text-success border-success/20 hover:bg-success/20",
  warning: "bg-warning/10 text-warning border-warning/20 hover:bg-warning/20",
  destructive: "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/20",
  info: "bg-info/10 text-info border-info/20 hover:bg-info/20",
  inactive: "bg-muted text-muted-foreground border-muted-foreground/10 hover:bg-muted/80",
};

const SelectDropdown: React.FC<SelectDropdownProps> = ({
  value,
  onChange,
  options,
  placeholder = "Select an option",
  disabled = false,
  className = "",
  variant = "default",
  searchable = false,
  searchPlaceholder = "Search...",
}) => {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  // While searching, hide non-matching options but keep the selected one so the trigger still shows it
  const visibleOptions = searchable && q ? options.filter((o) => o.value === value || o.label.toLowerCase().includes(q)) : options;
  const noMatches = searchable && q && !options.some((o) => o.value !== value && o.label.toLowerCase().includes(q));

  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      onOpenChange={(open) => {
        if (!open) setQuery("");
      }}
    >
      <SelectTrigger
        title={options.find((o) => o.value === value)?.label}
        className={`w-full h-[38px] border mb-1 rounded-lg text-sm gap-2 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed [&>svg]:shrink-0 ${dropdownVariants[variant]} ${className}`}
      >
        {/* Long values stay on one line and end with an ellipsis instead of wrapping out of the box */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1 text-left [&>span]:block [&>span]:min-w-0 [&>span]:truncate">
          {variant !== "default" && (
            <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" />
          )}
          <SelectValue placeholder={placeholder} />
        </div>
      </SelectTrigger>
      <SelectContent>
        {searchable && (
          <div className="sticky top-0 z-10 -mx-1 -mt-1 mb-1 flex items-center gap-2 border-b border-border bg-popover px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Radix Select treats typing as type-ahead and arrow keys as navigation; keep them in the input
              onKeyDown={(e) => e.stopPropagation()}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              autoFocus
            />
          </div>
        )}
        {noMatches && <div className="px-3 py-2 text-sm text-muted-foreground">No matches found</div>}
        {visibleOptions.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default SelectDropdown;
