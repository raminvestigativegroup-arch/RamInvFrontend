import React from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface TooltipTextProps {
  text?: string | null;
  className?: string;
}

/** Truncated text that shows the full value in a styled tooltip on hover. */
export const TooltipText: React.FC<TooltipTextProps> = ({ text, className }) => {
  if (!text) return null;
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn("block min-w-0 cursor-default", className)}>{text}</span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs break-words">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

export default TooltipText;
