export const STORE_METADATA = {
  name: "Himgiri Ladders",
  appName: "Himgiri Biller",
  legalName: "Kieshna Enterprise",
  tagline: "Your Own Hardware Store. Unbeatable Price. Get It Delivered at Doorsteps.",
  motto: "STRONGER • SAFER • HIGHER",
  phone: "+91 9599224945",
  rawPhone: "9599224945",
  email: "codaptivesolutions@gmail.com",
  gstNumber: "09HFHPB4839F1ZB",
  stateCode: "09",
  stateName: "Uttar Pradesh",
  placeOfSupply: "09-Uttar Pradesh",
  address: "Plot No 236, Ecotech 3, Udyog Khand 2, Greater Noida, Gautambudh Nagar - 201306",
  addressDetails: {
    plotNo: "Plot No 236",
    area: "Ecotech 3, Udyog Khand 2",
    city: "Greater Noida",
    district: "Gautambudh Nagar",
    state: "Uttar Pradesh",
    pincode: "201306",
  },
  hsnDefaults: {
    aluminium: "76169990",
    iron: "73269099",
  },
  defaultGstRate: 18,
} as const;

export const COLOR_SCHEMES = [
  { id: "himgiri", label: "Himgiri Orange", hex: "#f97316" },
  { id: "orange", label: "Sunset Orange", hex: "#ea580c" },
  { id: "zinc", label: "Graphite Zinc", hex: "#18181b" },
  { id: "slate", label: "Steel Slate", hex: "#64748b" },
  { id: "stone", label: "Warm Stone", hex: "#a8a29e" },
  { id: "gray", label: "Industrial Gray", hex: "#6b7280" },
  { id: "neutral", label: "Neutral Mono", hex: "#737373" },
  { id: "red", label: "Crimson Red", hex: "#dc2626" },
  { id: "rose", label: "Rose Accent", hex: "#f43f5e" },
  { id: "green", label: "Emerald Green", hex: "#22c55e" },
  { id: "blue", label: "Royal Blue", hex: "#2563eb" },
  { id: "violet", label: "Electric Violet", hex: "#7c3aed" },
] as const;

export type ColorSchemeId = (typeof COLOR_SCHEMES)[number]["id"];

export interface BrandingSettingsValue {
  store_name: string;
  logo_url?: string;
  tagline: string;
}

export interface ThemeSettingsValue {
  color_scheme: ColorSchemeId | string;
  radius: number;
}

export interface WatermarkSettingsValue {
  enabled: boolean;
  text: string;
  opacity: number;
}
