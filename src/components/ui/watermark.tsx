import { useWatermarkSettings } from "@/hooks/useStoreSettings";

export const Watermark = ({ orgId }: { orgId?: string | null }) => {
  const { data: settings } = useWatermarkSettings(orgId);

  if (!settings?.enabled) return null;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[9999] flex items-center justify-center overflow-hidden print:hidden"
      style={{ opacity: settings.opacity ?? 0.06 }}
    >
      <div className="flex flex-wrap items-center justify-center gap-24 p-12 -rotate-12 transform scale-125 select-none">
        {Array.from({ length: 20 }).map((_, i) => (
          <span key={i} className="text-4xl font-black text-foreground/50 whitespace-nowrap">
            {settings.text}
          </span>
        ))}
      </div>
    </div>
  );
};
