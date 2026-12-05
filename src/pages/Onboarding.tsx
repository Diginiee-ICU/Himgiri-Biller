import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import { BrandLogo } from "@/components/common/BrandLogo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { STORE_METADATA } from "@/config/brand";
import { productsService } from "@/services/productsService";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export default function Onboarding() {
  const { user } = useAuth();
  const { org, createOrganization } = useOrganization();

  const [name, setName] = useState(STORE_METADATA.name);
  const [legalName, setLegalName] = useState(STORE_METADATA.legalName);
  const [gstin, setGstin] = useState<string>(STORE_METADATA.gstNumber);
  const [phone, setPhone] = useState<string>(STORE_METADATA.rawPhone);
  const [address, setAddress] = useState<string>(STORE_METADATA.address);
  const [isPrimarySeller, setIsPrimarySeller] = useState(true);
  const [seedCatalog, setSeedCatalog] = useState(true);
  const [loading, setLoading] = useState(false);

  if (!user) return <Navigate to="/auth" replace />;
  if (org) return <Navigate to="/" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const created = await createOrganization({
        name,
        legal_name: legalName,
        gstin,
        phone,
        email: user.email || STORE_METADATA.email,
        address,
        state: STORE_METADATA.stateName,
        state_code: gstin.slice(0, 2) || STORE_METADATA.stateCode,
        is_primary_seller: isPrimarySeller,
      });
      if (created && seedCatalog) {
        await productsService.seedHimgiriCatalog(created.id);
      }
      toast.success("Organization workspace ready!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create organization");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-lg shadow-elevation-3">
        <CardHeader className="space-y-2">
          <BrandLogo size="md" badgeText="Setup" />
          <CardTitle>Initialize Billing Organization</CardTitle>
          <CardDescription>
            Configure your business profile for GST invoicing, B2B Network routing, and Mart-main
            order synchronization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Brand / Store Name *</Label>
                <Input required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Legal Entity Name</Label>
                <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>GSTIN</Label>
                <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1">
                <Label>Business Phone (10-digit)</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Registered Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <div>
                <p className="font-bold">Primary Himgiri Ladders Seller</p>
                <p className="text-[11px] text-muted-foreground">
                  Enables Live Mart-main Orders &amp; Stockflow Planner sync.
                </p>
              </div>
              <Switch checked={isPrimarySeller} onCheckedChange={setIsPrimarySeller} />
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <div>
                <p className="font-bold">Seed Himgiri Ladder SKUs</p>
                <p className="text-[11px] text-muted-foreground">
                  Preload 4–7 Step Iron &amp; Aluminium Ladders (HSN 73269099 / 76169990).
                </p>
              </div>
              <Switch checked={seedCatalog} onCheckedChange={setSeedCatalog} />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Launch Himgiri Biller
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
