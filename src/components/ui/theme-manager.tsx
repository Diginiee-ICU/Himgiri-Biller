import { useEffect } from "react";
import { useThemeSettings } from "@/hooks/useStoreSettings";
import { COLOR_SCHEMES } from "@/config/brand";

export const ThemeManager = ({ orgId }: { orgId?: string | null }) => {
  const { data: settings } = useThemeSettings(orgId);

  useEffect(() => {
    const scheme = settings?.color_scheme || "himgiri";
    const radius = settings?.radius ?? 0.5;
    const root = window.document.documentElement;

    root.classList.remove(...COLOR_SCHEMES.map((c) => `theme-${c.id}`));
    root.classList.add(`theme-${scheme}`);
    root.style.setProperty("--radius", `${radius}rem`);
  }, [settings]);

  return null;
};
