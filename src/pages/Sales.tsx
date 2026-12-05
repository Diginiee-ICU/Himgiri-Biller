import { useEffect, useState } from "react";
import { useOrganization } from "@/hooks/useOrganization";
import { documentsService } from "@/services/documentsService";
import type { BusinessDocument, DocumentType } from "@/types/documents";
import { DocumentEditorModal } from "@/components/invoices/DocumentEditorModal";
import { TaxInvoiceModal } from "@/components/invoices/TaxInvoiceModal";
import { downloadGstr1Json, downloadDocumentsExcel } from "@/utils/gstExport";
import { STORE_METADATA } from "@/config/brand";
import { formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, FilePlus2, FileSpreadsheet, Receipt } from "lucide-react";

const SALES_TABS: Array<{ value: DocumentType; label: string }> = [
  { value: "sales_invoice", label: "Sales Invoices" },
  { value: "quotation", label: "Quotations" },
  { value: "proforma_invoice", label: "Proforma" },
  { value: "delivery_challan", label: "Delivery Challans" },
  { value: "sales_return", label: "Sales Returns" },
];

export default function Sales() {
  const { org, orgId } = useOrganization();
  const [activeTab, setActiveTab] = useState<DocumentType>("sales_invoice");
  const [docs, setDocs] = useState<BusinessDocument[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<BusinessDocument | null>(null);

  const load = () => {
    if (!orgId) return;
    documentsService
      .listDocuments(orgId, [
        "sales_invoice",
        "quotation",
        "proforma_invoice",
        "delivery_challan",
        "sales_return",
        "credit_note",
      ])
      .then(setDocs)
      .catch(() => {});
  };

  useEffect(() => {
    load();
    window.addEventListener("himgiri_document_changed", load);
    return () => window.removeEventListener("himgiri_document_changed", load);
  }, [orgId]);

  const filtered = docs.filter((d) => d.docType === activeTab);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black">Sales, GST Invoices &amp; Compliance</h1>
          <p className="text-xs text-muted-foreground">
            Manage GST Tax Invoices, Quotations, Challans, Returns &amp; GSTR-1 exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadGstr1Json(org?.gstin || STORE_METADATA.gstNumber, docs)}
          >
            <Download className="w-3.5 h-3.5" />
            GSTR-1 JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadDocumentsExcel(filtered, `Himgiri_${activeTab}.xlsx`)}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </Button>
          <Button size="sm" onClick={() => setEditorOpen(true)}>
            <FilePlus2 className="w-3.5 h-3.5" />
            Create Document
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DocumentType)}>
        <TabsList className="flex flex-wrap h-auto">
          {SALES_TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            {SALES_TABS.find((t) => t.value === activeTab)?.label} ({filtered.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground py-8 text-center">
              No records in this tab yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 text-[11px] uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-3 py-2.5">Doc #</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Party</th>
                    <th className="px-3 py-2.5 text-right">Taxable</th>
                    <th className="px-3 py-2.5 text-right">GST</th>
                    <th className="px-3 py-2.5 text-right">Grand Total</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((d) => (
                    <tr key={d.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2.5 font-mono font-bold">{d.documentNumber}</td>
                      <td className="px-3 py-2.5">{d.docDate}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold">{d.partyName}</p>
                        {d.partyGstin && (
                          <p className="text-[10px] font-mono text-muted-foreground">{d.partyGstin}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatINR(d.taxableTotal)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatINR(d.taxTotal)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {formatINR(d.grandTotal)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge variant="outline" className="capitalize">
                          {d.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedInvoice(d)}
                        >
                          <Receipt className="w-3.5 h-3.5 text-primary" />
                          Invoice
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <DocumentEditorModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        defaultDocType={activeTab}
        onSaved={load}
      />
      <TaxInvoiceModal
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => !open && setSelectedInvoice(null)}
        document={selectedInvoice}
      />
    </div>
  );
}
