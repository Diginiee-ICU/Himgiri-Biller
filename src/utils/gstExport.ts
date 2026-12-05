import * as XLSX from "xlsx";
import type { BusinessDocument } from "@/types/documents";

function formatGstrDate(isoDate: string): string {
  const parts = (isoDate || "").split("-");
  if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return isoDate;
}

export function buildGstr1JsonPayload(
  sellerGstin: string,
  fp: string,
  docs: BusinessDocument[]
) {
  const sales = docs.filter(
    (d) => d.docType === "sales_invoice" && d.status !== "cancelled"
  );

  const b2bMap = new Map<string, any[]>();
  const b2cs: any[] = [];

  for (const inv of sales) {
    const pos = (inv.placeOfSupply || "09-Uttar Pradesh").slice(0, 2);
    const rate = inv.items[0]?.taxRate ?? 18;
    if (inv.partyGstin && inv.partyGstin.trim().length >= 15) {
      const ctin = inv.partyGstin.trim().toUpperCase();
      const existing = b2bMap.get(ctin) || [];
      existing.push({
        inum: inv.documentNumber,
        idt: formatGstrDate(inv.docDate),
        val: inv.grandTotal,
        pos,
        rchrg: "N",
        inv_typ: "R",
        itms: [
          {
            num: 1,
            itm_det: {
              rt: rate,
              txval: inv.taxableTotal,
              iamt: inv.igstTotal,
              camt: inv.cgstTotal,
              samt: inv.sgstTotal,
              csamt: 0,
            },
          },
        ],
      });
      b2bMap.set(ctin, existing);
    } else {
      b2cs.push({
        sply_ty: inv.igstTotal > 0 ? "INTER" : "INTRA",
        pos,
        typ: "OE",
        rt: rate,
        txval: inv.taxableTotal,
        iamt: inv.igstTotal,
        camt: inv.cgstTotal,
        samt: inv.sgstTotal,
        csamt: 0,
      });
    }
  }

  return {
    gstin: sellerGstin,
    fp,
    b2b: Array.from(b2bMap.entries()).map(([ctin, inv]) => ({ ctin, inv })),
    b2cs,
  };
}

export function downloadGstr1Json(sellerGstin: string, docs: BusinessDocument[]) {
  const now = new Date();
  const fp = `${String(now.getMonth() + 1).padStart(2, "0")}${now.getFullYear()}`;
  const payload = buildGstr1JsonPayload(sellerGstin, fp, docs);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GSTR1_${sellerGstin}_${fp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadDocumentsExcel(docs: BusinessDocument[], filename = "Himgiri_GST_Register.xlsx") {
  const rows = docs.map((d) => ({
    Document_No: d.documentNumber,
    Type: d.docType,
    Date: d.docDate,
    Party: d.partyName,
    GSTIN: d.partyGstin || "",
    Taxable: d.taxableTotal,
    CGST: d.cgstTotal,
    SGST: d.sgstTotal,
    IGST: d.igstTotal,
    Grand_Total: d.grandTotal,
    Paid: d.paidAmount,
    Balance_Due: d.balanceDue,
    Status: d.status,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "GST Register");
  XLSX.writeFile(wb, filename);
}
