import { useNetworkInvoices } from "@/hooks/useNetworkInvoices";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bell, CheckCircle2, Eye, Sparkles } from "lucide-react";
import { formatINR } from "@/lib/utils";
import { format } from "date-fns";

export function NetworkInboxDrawer() {
  const {
    inboxOpen,
    setInboxOpen,
    pendingInvoices,
    notifications,
    setReviewInvoice,
    approveInvoice,
    approvingId,
    markAsRead,
  } = useNetworkInvoices();

  return (
    <Dialog open={inboxOpen} onOpenChange={setInboxOpen}>
      <DialogContent className="max-w-xl max-h-[85vh] flex flex-col p-0 gap-0">
        <DialogHeader className="p-5 border-b border-border">
          <DialogTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            <span>B2B Network Inbox</span>
            {pendingInvoices.length > 0 && (
              <Badge className="ml-1">{pendingInvoices.length} Pending</Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 p-5 space-y-4">
          {pendingInvoices.length === 0 && notifications.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No inward network bills or notifications yet.
            </div>
          ) : (
            <div className="space-y-4">
              {pendingInvoices.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    Pending Auto-Inward Bills
                  </h4>
                  {pendingInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-4 rounded-xl border border-primary/30 bg-primary/5 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold">{inv.senderOrgName}</p>
                          <p className="text-xs text-muted-foreground">
                            Invoice #{inv.invoiceNumber} • {inv.items.length} item(s) • {inv.docDate}
                          </p>
                        </div>
                        <span className="font-mono font-black text-primary">
                          {formatINR(inv.grandTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReviewInvoice(inv)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Review
                        </Button>
                        <Button
                          size="sm"
                          disabled={approvingId === inv.id}
                          onClick={() => approveInvoice(inv.id)}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve &amp; Auto-Inward
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {notifications.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Recent Network Activity
                  </h4>
                  {notifications.slice(0, 20).map((n) => (
                    <div
                      key={n.id}
                      onClick={() => markAsRead(n.id)}
                      className="p-3 rounded-xl border border-border bg-card hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{n.title}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {format(new Date(n.created_at), "dd MMM HH:mm")}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
