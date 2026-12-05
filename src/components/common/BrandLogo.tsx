import React from "react";
import { cn } from "@/lib/utils";
import Logo from "@/assets/logo.svg";
import { STORE_METADATA } from "@/config/brand";

interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  showTagline?: boolean;
  showBadge?: boolean;
  badgeText?: string;
  variant?: "image" | "icon" | "full";
  customName?: string;
  customLogoUrl?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className,
  size = "md",
  showTagline = true,
  showBadge = true,
  badgeText = "B2B Biller",
  variant = "full",
  customName,
  customLogoUrl,
}) => {
  const imgSizes = {
    sm: "h-7",
    md: "h-9",
    lg: "h-12",
    xl: "h-16",
  };

  const titleSizes = {
    sm: "text-sm",
    md: "text-base sm:text-lg",
    lg: "text-lg sm:text-xl",
    xl: "text-2xl sm:text-3xl",
  };

  const logoSrc = customLogoUrl || Logo;
  const brandTitle = customName || STORE_METADATA.name;

  if (variant === "image") {
    return (
      <img
        src={logoSrc}
        alt={brandTitle}
        className={cn(imgSizes[size], "w-auto object-contain", className)}
      />
    );
  }

  return (
    <div className={cn("flex items-center gap-2.5 sm:gap-3 group", className)}>
      <div
        className={cn(
          "relative bg-white border border-border/40 p-1 flex items-center justify-center rounded-xl shadow-elevation-1 group-hover:scale-105 transition-all duration-300 shrink-0",
          size === "sm" && "w-9 h-7",
          size === "md" && "w-12 h-9",
          size === "lg" && "w-16 h-12",
          size === "xl" && "w-20 h-16"
        )}
      >
        <img
          src={logoSrc}
          alt={brandTitle}
          className="w-full h-full object-contain"
        />
      </div>

      <div>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "font-black tracking-tight text-foreground group-hover:text-primary transition-colors block leading-none",
              titleSizes[size]
            )}
          >
            {brandTitle}
          </span>
          {showBadge && (
            <span className="bg-primary/10 text-primary text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase border border-primary/20">
              {badgeText}
            </span>
          )}
        </div>
        {showTagline && (
          <span className="text-[8px] sm:text-[10px] font-bold text-muted-foreground tracking-wider block mt-0.5 uppercase">
            {STORE_METADATA.motto}
          </span>
        )}
      </div>
    </div>
  );
};

export default BrandLogo;
