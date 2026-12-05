import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase, isSupabaseConfigured } from "@/integrations/supabase/client";
import {
  STORE_METADATA,
  type BrandingSettingsValue,
  type ThemeSettingsValue,
  type WatermarkSettingsValue,
} from "@/config/brand";

const LOCAL_SETTINGS_PREFIX = "himgiri_biller_setting_";

function readLocalSetting<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${LOCAL_SETTINGS_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalSetting<T>(key: string, value: T) {
  try {
    localStorage.setItem(`${LOCAL_SETTINGS_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const DEFAULT_BRANDING: BrandingSettingsValue = {
  store_name: STORE_METADATA.appName,
  tagline: STORE_METADATA.motto,
};

const DEFAULT_THEME: ThemeSettingsValue = {
  color_scheme: "himgiri",
  radius: 0.5,
};

const DEFAULT_WATERMARK: WatermarkSettingsValue = {
  enabled: false,
  text: STORE_METADATA.name.toUpperCase(),
  opacity: 0.06,
};

async function fetchStoreSetting<T>(orgId: string | null | undefined, settingKey: string, fallback: T): Promise<T> {
  const localFallback = readLocalSetting<T>(settingKey, fallback);
  if (!isSupabaseConfigured || !orgId) return localFallback;

  try {
    const { data, error } = await supabase
      .from("store_settings")
      .select("setting_value")
      .eq("org_id", orgId)
      .eq("setting_key", settingKey)
      .maybeSingle();

    if (error || !data?.setting_value) return localFallback;
    const merged = { ...fallback, ...(data.setting_value as Record<string, unknown>) } as T;
    writeLocalSetting(settingKey, merged);
    return merged;
  } catch {
    return localFallback;
  }
}

async function upsertStoreSetting<T>(orgId: string | null | undefined, settingKey: string, value: T): Promise<T> {
  writeLocalSetting(settingKey, value);
  if (!isSupabaseConfigured || !orgId) return value;

  const { error } = await supabase
    .from("store_settings")
    .upsert(
      {
        org_id: orgId,
        setting_key: settingKey,
        setting_value: value as Record<string, unknown>,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "org_id,setting_key" }
    );

  if (error) {
    throw error;
  }
  return value;
}

export function useBrandingSettings(orgId?: string | null) {
  return useQuery({
    queryKey: ["store-setting", orgId || "local", "branding"],
    queryFn: () => fetchStoreSetting(orgId, "branding", DEFAULT_BRANDING),
    staleTime: 60_000,
  });
}

export function useUpdateBrandingSettings(orgId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: BrandingSettingsValue) => upsertStoreSetting(orgId, "branding", value),
    onSuccess: (data) => {
      qc.setQueryData(["store-setting", orgId || "local", "branding"], data);
      qc.invalidateQueries({ queryKey: ["store-setting"] });
    },
  });
}

export function useThemeSettings(orgId?: string | null) {
  return useQuery({
    queryKey: ["store-setting", orgId || "local", "theme"],
    queryFn: () => fetchStoreSetting(orgId, "theme", DEFAULT_THEME),
    staleTime: 60_000,
  });
}

export function useUpdateThemeSettings(orgId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: ThemeSettingsValue) => upsertStoreSetting(orgId, "theme", value),
    onSuccess: (data) => {
      qc.setQueryData(["store-setting", orgId || "local", "theme"], data);
      qc.invalidateQueries({ queryKey: ["store-setting"] });
    },
  });
}

export function useWatermarkSettings(orgId?: string | null) {
  return useQuery({
    queryKey: ["store-setting", orgId || "local", "watermark"],
    queryFn: () => fetchStoreSetting(orgId, "watermark", DEFAULT_WATERMARK),
    staleTime: 60_000,
  });
}

export function useUpdateWatermarkSettings(orgId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: WatermarkSettingsValue) => upsertStoreSetting(orgId, "watermark", value),
    onSuccess: (data) => {
      qc.setQueryData(["store-setting", orgId || "local", "watermark"], data);
      qc.invalidateQueries({ queryKey: ["store-setting"] });
    },
  });
}
