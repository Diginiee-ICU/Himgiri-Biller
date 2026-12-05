export interface LedgerEntryInput {
  id: string;
  date: string;
  kind: "invoice" | "payment" | "return" | "opening";
  reference: string;
  description: string;
  debit: number;
  credit: number;
}

export interface ReconciledLedgerRow extends LedgerEntryInput {
  runningBalance: number;
}

export function reconcilePartyLedger(
  openingBalance: number,
  balanceType: "receivable" | "payable",
  entries: LedgerEntryInput[]
): { rows: ReconciledLedgerRow[]; closingBalance: number } {
  const initial = balanceType === "receivable" ? Number(openingBalance || 0) : -Number(openingBalance || 0);

  const sorted = [...entries].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let running = initial;
  const rows: ReconciledLedgerRow[] = [];

  if (initial !== 0) {
    rows.push({
      id: "opening-balance",
      date: sorted[0]?.date || new Date().toISOString().split("T")[0],
      kind: "opening",
      reference: "OPENING",
      description: `Opening Balance (${balanceType})`,
      debit: initial > 0 ? initial : 0,
      credit: initial < 0 ? Math.abs(initial) : 0,
      runningBalance: Number(running.toFixed(2)),
    });
  }

  for (const entry of sorted) {
    running = running + Number(entry.debit || 0) - Number(entry.credit || 0);
    rows.push({
      ...entry,
      runningBalance: Number(running.toFixed(2)),
    });
  }

  return {
    rows,
    closingBalance: Number(running.toFixed(2)),
  };
}
