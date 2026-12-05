import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import type { NetworkInvoice, NetworkNotification } from "@/types/networkInvoicing";
import {
  networkInvoicingService,
  getOrCreateB2BRealtimeChannel,
  isInvoiceForOrg,
} from "@/services/networkInvoicingService";
import { useOrganization, type OrgData } from "@/hooks/useOrganization";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, isSupabaseConfigured } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

export function playNetworkChimeAndVibrate() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(587.33, now);
      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.28);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(880, now + 0.1);
      gain2.gain.setValueAtTime(0.22, now + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.45);
    }
  } catch {
    // ignore audio restrictions
  }

  Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
    try {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    } catch {
      // ignore
    }
  });
}

interface NetworkInvoicesContextType {
  inwardInvoices: NetworkInvoice[];
  outwardInvoices: NetworkInvoice[];
  pendingInvoices: NetworkInvoice[];
  pendingCount: number;
  notifications: NetworkNotification[];
  unreadCount: number;
  loading: boolean;
  approvingId: string | null;
  rejectingId: string | null;
  inboxOpen: boolean;
  setInboxOpen: (open: boolean) => void;
  reviewInvoice: NetworkInvoice | null;
  setReviewInvoice: (inv: NetworkInvoice | null) => void;
  approveInvoice: (invoiceId: string) => Promise<boolean>;
  rejectInvoice: (invoiceId: string, reason?: string) => Promise<boolean>;
  markAsRead: (notificationId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const NetworkInvoicesContext = createContext<NetworkInvoicesContextType>({
  inwardInvoices: [],
  outwardInvoices: [],
  pendingInvoices: [],
  pendingCount: 0,
  notifications: [],
  unreadCount: 0,
  loading: false,
  approvingId: null,
  rejectingId: null,
  inboxOpen: false,
  setInboxOpen: () => {},
  reviewInvoice: null,
  setReviewInvoice: () => {},
  approveInvoice: async () => false,
  rejectInvoice: async () => false,
  markAsRead: async () => {},
  refresh: async () => {},
});

export function NetworkInvoicesProvider({ children }: { children: React.ReactNode }) {
  const { org, orgId } = useOrganization();
  const { user } = useAuth();

  const [inwardInvoices, setInwardInvoices] = useState<NetworkInvoice[]>([]);
  const [outwardInvoices, setOutwardInvoices] = useState<NetworkInvoice[]>([]);
  const [notifications, setNotifications] = useState<NetworkNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [reviewInvoice, setReviewInvoice] = useState<NetworkInvoice | null>(null);

  const userName = (user?.user_metadata?.full_name as string) || undefined;
  const userEmail = user?.email || undefined;
  const userPhone = user?.phone || (user?.user_metadata?.phone as string) || undefined;

  const orgRef = useRef<OrgData | null>(org);
  orgRef.current = org;
  const userRef = useRef({ userName, userEmail, userPhone });
  userRef.current = { userName, userEmail, userPhone };

  const handledEventIdsRef = useRef<Map<string, number>>(new Map());
  const knownPendingIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  const handleIncomingInvoiceEvent = useCallback(
    (networkInvoice?: NetworkInvoice, notification?: NetworkNotification) => {
      const currentOrg = orgRef.current;
      if (!networkInvoice || !currentOrg) return;

      const u = userRef.current;
      const isRecipient = isInvoiceForOrg(
        networkInvoice,
        currentOrg.id,
        currentOrg.phone,
        currentOrg.gstin,
        currentOrg.name,
        u.userName,
        u.userEmail,
        u.userPhone
      );

      if (!isRecipient || networkInvoice.senderOrgId === currentOrg.id) return;

      networkInvoicingService.ingestIncomingNetworkInvoice(
        networkInvoice,
        notification,
        currentOrg.id
      );

      const now = Date.now();
      const lastSeen = handledEventIdsRef.current.get(networkInvoice.id);
      if (!lastSeen || now - lastSeen > 10000) {
        handledEventIdsRef.current.set(networkInvoice.id, now);
        playNetworkChimeAndVibrate();

        toast.info(`New Inward B2B Bill from ${networkInvoice.senderOrgName}`, {
          description: `Invoice #${networkInvoice.invoiceNumber} • ₹${Number(
            networkInvoice.grandTotal
          ).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
          duration: 9000,
          action: {
            label: "Review & Inward",
            onClick: () => {
              setReviewInvoice(networkInvoice);
              setInboxOpen(true);
            },
          },
        });
      }
    },
    []
  );

  const refresh = useCallback(async () => {
    const currentOrg = orgRef.current;
    if (!orgId || !currentOrg) {
      setInwardInvoices([]);
      setOutwardInvoices([]);
      setNotifications([]);
      return;
    }

    setLoading(true);
    try {
      const u = userRef.current;
      const [{ inward, outward }, notifs] = await Promise.all([
        networkInvoicingService.fetchAllInvoicesForOrg(
          orgId,
          currentOrg.phone,
          currentOrg.gstin,
          currentOrg.name,
          u.userName,
          u.userEmail,
          u.userPhone
        ),
        networkInvoicingService.fetchNotificationsForOrg(
          orgId,
          currentOrg.phone,
          currentOrg.gstin,
          currentOrg.name,
          u.userName,
          u.userEmail,
          u.userPhone
        ),
      ]);

      setInwardInvoices(inward);
      setOutwardInvoices(outward);
      setNotifications(notifs);

      const pending = inward.filter((i) => i.status === "pending");
      if (initialLoadedRef.current) {
        for (const inv of pending) {
          if (!knownPendingIdsRef.current.has(inv.id)) {
            knownPendingIdsRef.current.add(inv.id);
            handleIncomingInvoiceEvent(inv);
          }
        }
      } else {
        pending.forEach((inv) => knownPendingIdsRef.current.add(inv.id));
        initialLoadedRef.current = true;
      }
    } catch (err) {
      console.warn("[useNetworkInvoices] refresh error:", err);
    } finally {
      setLoading(false);
    }
  }, [orgId, handleIncomingInvoiceEvent]);

  useEffect(() => {
    initialLoadedRef.current = false;
    knownPendingIdsRef.current.clear();
    refresh();

    const pollInterval = setInterval(() => {
      refresh();
    }, 10_000);

    const handleDomEvent = (e?: Event) => {
      const detail = (e as CustomEvent<{ type?: string; payload?: any }>)?.detail;
      if (detail?.type === "INVOICE_CREATED" && detail.payload?.networkInvoice) {
        handleIncomingInvoiceEvent(
          detail.payload.networkInvoice,
          detail.payload.notification
        );
      }
      refresh();
    };

    window.addEventListener("himgiri_network_update", handleDomEvent);
    window.addEventListener("himgiri_org_changed", handleDomEvent);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("himgiri_biller_network_channel");
      bc.onmessage = (ev) => {
        if (ev.data?.type === "INVOICE_CREATED" && ev.data.payload?.networkInvoice) {
          handleIncomingInvoiceEvent(ev.data.payload.networkInvoice, ev.data.payload.notification);
        }
        refresh();
      };
    } catch {
      // ignore
    }

    const rtChannel = getOrCreateB2BRealtimeChannel();
    if (rtChannel) {
      rtChannel
        .on("broadcast", { event: "INVOICE_CREATED" }, ({ payload }) => {
          if (payload?.networkInvoice) {
            handleIncomingInvoiceEvent(payload.networkInvoice, payload.notification);
          }
          refresh();
        })
        .on("broadcast", { event: "INVOICE_APPROVED" }, () => refresh())
        .on("broadcast", { event: "INVOICE_REJECTED" }, () => refresh())
        .subscribe();
    }

    let cdcChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured && orgId) {
      cdcChannel = supabase
        .channel(`b2b-cdc-${orgId.slice(0, 8)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "network_invoices" },
          () => refresh()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "network_notifications" },
          () => refresh()
        )
        .subscribe();
    }

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener("himgiri_network_update", handleDomEvent);
      window.removeEventListener("himgiri_org_changed", handleDomEvent);
      bc?.close();
      if (cdcChannel) supabase.removeChannel(cdcChannel);
    };
  }, [orgId, refresh, handleIncomingInvoiceEvent]);

  const approveInvoice = async (invoiceId: string) => {
    if (!org) return false;
    setApprovingId(invoiceId);
    try {
      const { purchaseInvoice } = await networkInvoicingService.approveNetworkInvoice(
        invoiceId,
        org,
        user?.id
      );
      toast.success(
        `Auto-Inward Complete! Created Purchase Bill #${purchaseInvoice.documentNumber} & updated stock.`
      );
      await refresh();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to auto-inward invoice");
      return false;
    } finally {
      setApprovingId(null);
    }
  };

  const rejectInvoice = async (invoiceId: string, reason?: string) => {
    if (!org) return false;
    setRejectingId(invoiceId);
    try {
      await networkInvoicingService.rejectNetworkInvoice(invoiceId, org, reason);
      toast.info("Network invoice rejected.");
      await refresh();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reject invoice");
      return false;
    } finally {
      setRejectingId(null);
    }
  };

  const markAsRead = async (notificationId: string) => {
    await networkInvoicingService.markNotificationRead(notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, status: "read" } : n))
    );
  };

  const pendingInvoices = inwardInvoices.filter((i) => i.status === "pending");
  const unreadCount = notifications.filter((n) => n.status === "unread").length;

  return (
    <NetworkInvoicesContext.Provider
      value={{
        inwardInvoices,
        outwardInvoices,
        pendingInvoices,
        pendingCount: pendingInvoices.length,
        notifications,
        unreadCount,
        loading,
        approvingId,
        rejectingId,
        inboxOpen,
        setInboxOpen,
        reviewInvoice,
        setReviewInvoice,
        approveInvoice,
        rejectInvoice,
        markAsRead,
        refresh,
      }}
    >
      {children}
    </NetworkInvoicesContext.Provider>
  );
}

export function useNetworkInvoices() {
  return useContext(NetworkInvoicesContext);
}
