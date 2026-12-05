import { describe, it, expect } from "vitest";
import {
  normalizePhoneNumber,
  isBusinessNameMatch,
  isInvoiceForOrg,
} from "@/services/networkInvoicingService";
import type { NetworkInvoice } from "@/types/networkInvoicing";

const sampleInvoice: NetworkInvoice = {
  id: "11111111-1111-4111-8111-111111111111",
  senderOrgId: "org-seller",
  senderOrgName: "Himgiri Ladders",
  senderOrgGstin: "09HFHPB4839F1ZB",
  recipientOrgName: "Apex Hardware Distributors",
  recipientPhone: "+91 98765 43210",
  recipientGstin: "27ABCDE1234F1Z5",
  invoiceNumber: "INV-2026-001",
  docDate: "2026-12-05",
  items: [],
  subtotal: 10000,
  discountTotal: 0,
  taxableTotal: 10000,
  cgstTotal: 0,
  sgstTotal: 0,
  igstTotal: 1800,
  taxTotal: 1800,
  grandTotal: 11800,
  status: "pending",
  created_at: "2026-12-05T10:00:00Z",
};

describe("B2B Network Isolation & Matching", () => {
  it("normalizes Indian mobile numbers to trailing 10 digits", () => {
    expect(normalizePhoneNumber("+91 95992 24945")).toBe("9599224945");
    expect(normalizePhoneNumber("09876543210")).toBe("9876543210");
  });

  it("blocks generic business stop-words from false cross-tenant matching", () => {
    expect(isBusinessNameMatch("Himgiri Enterprises Pvt Ltd", "Sharma Enterprises")).toBe(false);
    expect(isBusinessNameMatch("Apex Hardware Store", "Apex Hardware Distributors")).toBe(true);
  });

  it("strictly isolates sender org from receiving its own outward invoice", () => {
    expect(
      isInvoiceForOrg(
        sampleInvoice,
        "org-seller",
        "9876543210",
        "27ABCDE1234F1Z5",
        "Apex Hardware Distributors"
      )
    ).toBe(false);

    expect(
      isInvoiceForOrg(sampleInvoice, "org-buyer", "9876543210", "", "")
    ).toBe(true);

    expect(
      isInvoiceForOrg(sampleInvoice, "org-buyer", "", "27ABCDE1234F1Z5", "")
    ).toBe(true);
  });
});
