import { Truck, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACTIVE_QUEUE_STATUSES } from "@/lib/martOrdersBridge";

interface OrderQueueBadgeProps {
  status: string;
  queuePosition?: number | null;
  ordersAhead?: number;
  className?: string;
}

export function OrderQueueBadge({
  status,
  queuePosition,
  ordersAhead = 0,
  className,
}: OrderQueueBadgeProps) {
  const normalized = (status || "").toLowerCase();

  if (["out_for_delivery", "dispatched", "en_route"].includes(normalized)) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-600 border border-purple-500/25",
          className
        )}
      >
        <Truck className="w-3 h-3" />
        <span>Dispatched • En Route</span>
      </span>
    );
  }

  if (["completed", "delivered"].includes(normalized)) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/25",
          className
        )}
      >
        <CheckCircle2 className="w-3 h-3" />
        <span>Delivered</span>
      </span>
    );
  }

  if (!ACTIVE_QUEUE_STATUSES.includes(normalized)) return null;

  const pos = queuePosition || 1;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30",
        className
      )}
    >
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
      </span>
      <span>Queue #{pos}</span>
      <span className="text-[10px] font-medium border-l border-amber-500/30 pl-1.5">
        {ordersAhead === 0 ? "Next in line" : `${ordersAhead} ahead`}
      </span>
    </span>
  );
}
