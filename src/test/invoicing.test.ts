import { describe, it, expect } from "vitest";
import { calculateInvoiceBreakdown, isInterStateSupply } from "@/utils/invoiceCalculations";
import { numberToIndianRupees } from "@/utils/numberToWords";
import { getDiscountTier, inferLadderHsn } from "@/utils/bundlePricing";

describe("GST Invoicing & Himgiri Ladder Calculations", () => {
  it("computes intra-state exclusive GST as equal CGST + SGST", () => {
    const res = calculateInvoiceBreakdown({
      items: [
        {
          quantity: 10,
          rate: 1000,
          discountPercent: 0,
          discountAmount: 0,
          taxRate: 18,
          taxType: "exclusive",
        },
      ],
      defaultTaxType: "exclusive",
      overallDiscountType: "flat",
      overallDiscountValue: 0,
      autoRoundOff: true,
      manualRoundOff: 0,
      isInterState: false,
    });

    expect(res.totals.taxableTotal).toBe(10000);
    expect(res.totals.cgstTotal).toBe(900);
    expect(res.totals.sgstTotal).toBe(900);
    expect(res.totals.igstTotal).toBe(0);
    expect(res.totals.grandTotal).toBe(11800);
  });

  it("computes inter-state inclusive GST as IGST", () => {
    const res = calculateInvoiceBreakdown({
      items: [
        {
          quantity: 1,
          rate: 1180,
          discountPercent: 0,
          discountAmount: 0,
          taxRate: 18,
          taxType: "inclusive",
        },
      ],
      defaultTaxType: "inclusive",
      overallDiscountType: "flat",
      overallDiscountValue: 0,
      autoRoundOff: true,
      manualRoundOff: 0,
      isInterState: true,
    });

    expect(res.totals.taxableTotal).toBe(1000);
    expect(res.totals.igstTotal).toBe(180);
    expect(res.totals.cgstTotal).toBe(0);
    expect(res.totals.grandTotal).toBe(1180);
  });

  it("detects inter-state supply via 2-digit GSTIN state code", () => {
    expect(isInterStateSupply("09HFHPB4839F1ZB", "09ABCDE1234F1Z5")).toBe(false);
    expect(isInterStateSupply("09HFHPB4839F1ZB", "27ABCDE1234F1Z5")).toBe(true);
  });

  it("formats Indian Rupee words and ladder HSN/tiers accurately", () => {
    expect(numberToIndianRupees(26500)).toBe("Rupees Twenty Six Thousand Five Hundred Only");
    expect(inferLadderHsn("Himgiri 6-Step Iron Fold Ladder")).toBe("73269099");
    expect(inferLadderHsn("Himgiri 5-Step Aluminium Ladder")).toBe("76169990");
    expect(getDiscountTier(120).discountPercentage).toBe(15);
  });
});
