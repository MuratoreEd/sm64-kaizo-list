import { canUse, FEATURES, type Feature } from "@kaizo/shared";
import type { ReactNode } from "react";
import { RequireRole, useAuth } from "./auth";

/** Whether the visitor can use a feature that may still be in beta (FEATURES in shared). */
export const useFeature = (feature: Feature) => canUse(useAuth().me?.role, feature);

/** Shows children only to those the feature is open to, with a note while that isn't everyone. */
export function RequireFeature({ feature, children }: { feature: Feature; children: ReactNode }) {
  const audience = FEATURES[feature];
  if (audience === "everyone") return <>{children}</>;
  return (
    <RequireRole role={audience}>
      <p className="beta-note muted">
        <strong>Beta.</strong> Not open to everyone yet. If something looks wrong, tell a mod.
      </p>
      {children}
    </RequireRole>
  );
}
