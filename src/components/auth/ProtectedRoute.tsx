import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization, type OrgRole } from "@/hooks/useOrganization";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: OrgRole[];
  requirePrimarySeller?: boolean;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  requirePrimarySeller = false,
}: ProtectedRouteProps) {
  const { user, loading: authLoading } = useAuth();
  const { org, userRole, isPrimarySeller, loading: orgLoading } = useOrganization();
  const location = useLocation();

  if (authLoading || orgLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-sm font-medium text-muted-foreground animate-pulse">
          Loading Himgiri Biller workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  if (!org) {
    return <Navigate to="/onboarding" replace />;
  }

  if (requirePrimarySeller && !isPrimarySeller) {
    return <Navigate to="/" replace />;
  }

  if (allowedRoles && userRole && !allowedRoles.includes(userRole)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
