import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-8 text-center",
        className,
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card shadow-xs">
        <Icon className="h-4 w-4 text-emerald-500" />
      </div>
      <h4 className="text-xs font-semibold tracking-tight text-foreground">{title}</h4>
      <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
