import type { PlanTier } from "../types";

export interface AccountEntitlements {
  tier: PlanTier;
  isPaid: boolean;
  isUltra: boolean;
}

function normalizeString(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/**
 * Resolves Twixie account entitlements from Clerk publicMetadata.
 * Pro Ultra automatically includes all Pro features.
 */
export function resolveAccountEntitlements(publicMetadata: unknown): AccountEntitlements {
  if (!publicMetadata || typeof publicMetadata !== "object") {
    return { tier: "free", isPaid: false, isUltra: false };
  }

  const meta = publicMetadata as Record<string, unknown>;
  const plan = normalizeString(meta.plan);
  const tierName = normalizeString(meta.tier);

  const isUltra =
    meta.ultra === true ||
    meta.proUltra === true ||
    meta.pro_ultra === true ||
    plan === "ultra" ||
    plan === "pro_ultra" ||
    plan === "pro-ultra" ||
    tierName === "ultra" ||
    tierName === "pro_ultra" ||
    tierName === "pro-ultra";

  const isPaid =
    isUltra ||
    meta.paid === true ||
    meta.pro === true ||
    plan === "pro" ||
    tierName === "pro";

  const tier: PlanTier = isUltra ? "ultra" : isPaid ? "pro" : "free";
  return { tier, isPaid, isUltra };
}
