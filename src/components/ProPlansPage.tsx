import { lazy, Suspense, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Lock,
  Minus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { config } from "@/lib/config";
import type { AuthState } from "@/types";

const ClerkSignInPrompt = lazy(() => import("./ClerkSignInPrompt"));

interface ProPlansPageProps {
  auth: AuthState;
  authError: string | null;
  onBack: () => void;
  onOpenTerms: () => void;
}

const FREE_FEATURES = [
  "Local Unity AssetBundle parsing (UnityFS, UnityRaw, UnityWeb)",
  "Texture2D, Sprite, Mesh, Material, AudioClip & TextAsset previews",
  "Single-asset downloads and standard ZIP archive export",
  "Dependency graph & serialized metadata inspection",
  "100% on-device privacy — files never leave your browser",
];

const PRO_FEATURES = [
  "Everything in Free",
  "Interactive Spine animation viewer (3.8, 4.0, 4.1 & 4.2)",
  "Animation & skin switcher with multi-page atlas support",
  "Timeline scrubbing, speed controls & fullscreen mode",
  "Debug overlays for bones, regions, meshes & bounds",
];

const ULTRA_FEATURES = [
  "Everything in Pro, plus full studio export & analysis tools",
  "Spine Studio capture: Transparent/Chroma backdrop, PNG snapshots & 60fps WebM recording",
  "Deterministic Spine Sprite Sheet exporter (packed PNG + JSON atlas ZIP)",
  "One-click Spine Package & Batch Spine ZIP exporter (.skel + .atlas + textures)",
  "Multi-Bundle Diff & Analytics: compare patches (Added/Removed/Modified) & CSV/JSON audits",
  "3D Mesh Pro Studio: binary .glb (glTF 2.0) export, turntable & Normals/Clay shading",
  "Texture Channel & Pixel Inspector: isolate R/G/B/A channels, RGBA/Hex eyedropper & WebP/JPG",
];

const COMPARISON_ROWS: Array<{
  feature: string;
  free: string | boolean;
  pro: string | boolean;
  ultra: string | boolean;
}> = [
  { feature: "Unity AssetBundle inspection & metadata", free: true, pro: true, ultra: true },
  { feature: "Texture, Mesh, Audio, Text & Material preview", free: true, pro: true, ultra: true },
  { feature: "Single-asset & standard ZIP export", free: true, pro: true, ultra: true },
  { feature: "Spine animation player (3.8 – 4.2)", free: false, pro: true, ultra: true },
  { feature: "Spine debug overlays & timeline scrubbing", free: false, pro: true, ultra: true },
  { feature: "Spine transparent/chroma PNG frame capture", free: false, pro: false, ultra: true },
  { feature: "Spine 60fps WebM video recording", free: false, pro: false, ultra: true },
  { feature: "Spine Sprite Sheet PNG + JSON ZIP export", free: false, pro: false, ultra: true },
  { feature: "One-click & batch Spine Package ZIP exporter", free: false, pro: false, ultra: true },
  { feature: "Multi-Bundle Diff (Added / Modified / Removed)", free: false, pro: false, ultra: true },
  { feature: "Bundle storage analytics & CSV / JSON audits", free: false, pro: false, ultra: true },
  { feature: "Multi-bundle unified workspace ZIP export", free: false, pro: false, ultra: true },
  { feature: "3D Mesh binary .glb (glTF 2.0) & studio shading", free: false, pro: false, ultra: true },
  { feature: "Texture R/G/B/A channel isolation & eyedropper", free: false, pro: false, ultra: true },
  { feature: "Texture WebP & JPEG conversion export", free: false, pro: false, ultra: true },
];

function MatrixCell({ value }: { value: string | boolean }) {
  if (typeof value === "string") return <span>{value}</span>;
  if (value) return <Check aria-label="Included" size={15} className="matrix-check" />;
  return <Minus aria-label="Not included" size={14} className="matrix-dash" />;
}

export function ProPlansPage({ auth, authError, onBack, onOpenTerms }: ProPlansPageProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const kofiButtonSrc = `${import.meta.env.BASE_URL}kofi-button.png`;

  const currentTierLabel = auth.isUltra
    ? "Pro Ultra Active"
    : auth.isPaid
      ? "Pro Active"
      : "Free Plan";

  const handleRefresh = async () => {
    if (!auth.refreshAccess) return;
    setRefreshing(true);
    setRefreshNote(null);
    try {
      await auth.refreshAccess();
      setRefreshNote("Checked account entitlements. If you just paid, activation may take a little while.");
    } catch (error) {
      setRefreshNote(error instanceof Error ? error.message : "Could not refresh account status.");
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main id="pro-plans-page" className="pro-plans-page" aria-label="Twixie Pro and Pro Ultra plans">
      <div className="pro-plans-container">
        <div className="pro-plans-topbar">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            Back to Workspace
          </Button>
          <div className="pro-plans-status-bar">
            <Badge
              variant={auth.isUltra ? "secondary" : auth.isPaid ? "secondary" : "outline"}
              className={auth.isUltra ? "ultra-account-badge" : auth.isPaid ? "pro-account-badge" : undefined}
            >
              {auth.isUltra ? (
                <Sparkles aria-hidden="true" size={12} />
              ) : auth.isPaid ? (
                <Crown aria-hidden="true" size={12} />
              ) : null}
              {currentTierLabel}
            </Badge>
            {auth.isSignedIn && auth.refreshAccess && (
              <Button variant="outline" size="sm" onClick={() => void handleRefresh()} disabled={refreshing}>
                <RefreshCw aria-hidden="true" className={refreshing ? "animate-spin" : undefined} />
                {refreshing ? "Checking..." : "Refresh access"}
              </Button>
            )}
          </div>
        </div>

        <section className="pro-plans-hero">
          <div className="pro-plans-hero-badges">
            <Badge variant="secondary" className="pro-account-badge">
              <Crown aria-hidden="true" size={12} />
              Twixie Pro
            </Badge>
            <Badge variant="secondary" className="ultra-account-badge">
              <Sparkles aria-hidden="true" size={12} />
              Pro Ultra — Limited Discount ($25/mo)
            </Badge>
          </div>
          <h1>Upgrade your Unity AssetBundle studio</h1>
          <p>
            Standard inspection and raw extraction stay free forever. Upgrade to <strong>Pro</strong> for Spine
            animation playback, or step up to <strong>Pro Ultra</strong> for studio-grade capture, batch exports,
            bundle diffing, 3D GLB conversion, and channel inspection — all running 100% locally in your browser.
          </p>
          {refreshNote && <p className="pro-plans-refresh-note" role="status">{refreshNote}</p>}
        </section>

        {!auth.clerkEnabled ? (
          <div className="pro-plans-auth-banner" role="status">
            <Lock aria-hidden="true" size={16} />
            <div>
              <strong>Account sign-in is required to activate Pro or Pro Ultra.</strong>
              <p>{authError || "Configure Clerk authentication to sign in and link your Ko-fi purchase."}</p>
            </div>
          </div>
        ) : !auth.isSignedIn ? (
          <div className="pro-plans-auth-banner">
            <Lock aria-hidden="true" size={16} />
            <div className="pro-plans-auth-banner-copy">
              <strong>Sign in before paying so access links to your account</strong>
              <p>Create a free account or sign in first, then choose Pro ({config.proPriceLabel}) or Pro Ultra ({config.proUltraPriceLabel}).</p>
            </div>
            <Suspense fallback={null}>
              <ClerkSignInPrompt />
            </Suspense>
          </div>
        ) : (
          <div className="pro-plans-auth-banner is-signed-in">
            <ShieldCheck aria-hidden="true" size={16} />
            <div className="pro-plans-auth-banner-copy">
              <strong>Signed in{auth.userEmail ? ` as ${auth.userEmail}` : ""}</strong>
              <p>
                {auth.isUltra
                  ? "Your account has full Pro Ultra access enabled across all workspace and preview tools."
                  : auth.isPaid
                    ? "Your account has Twixie Pro active. Upgrade to Pro Ultra anytime for capture, diffing, GLB, and channel tools."
                    : "Choose a plan below on Ko-fi, then click Refresh access once your account status is updated."}
              </p>
            </div>
          </div>
        )}

        <section className="pro-tier-grid" aria-label="Pricing tiers">
          <Card className="pro-tier-card">
            <CardHeader>
              <div className="pro-tier-header-row">
                <Badge variant="outline">Starter</Badge>
                {!auth.isPaid && <Badge variant="secondary">Current</Badge>}
              </div>
              <CardTitle>Free</CardTitle>
              <div className="pro-tier-price">
                <span className="price-amount">$0</span>
                <span className="price-cadence">forever</span>
              </div>
              <CardDescription>
                Essential local AssetBundle inspection, previews, and raw extraction for everyone.
              </CardDescription>
            </CardHeader>
            <CardContent className="pro-tier-content">
              <ul className="pro-feature-list">
                {FREE_FEATURES.map((feature) => (
                  <li key={feature}>
                    <CheckCircle2 aria-hidden="true" size={15} />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="pro-tier-cta">
                <Button variant="outline" className="w-full" onClick={onBack}>
                  Continue in Workspace
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className={`pro-tier-card is-pro ${auth.isPaid && !auth.isUltra ? "is-current-plan" : ""}`}>
            <CardHeader>
              <div className="pro-tier-header-row">
                <Badge variant="secondary" className="pro-account-badge">
                  <Crown aria-hidden="true" size={12} />
                  Pro
                </Badge>
                {auth.isPaid && !auth.isUltra && <Badge variant="secondary">Active</Badge>}
                {auth.isUltra && <Badge variant="outline">Included in Ultra</Badge>}
              </div>
              <CardTitle>Twixie Pro</CardTitle>
              <div className="pro-tier-price">
                <span className="price-amount">{config.proPriceLabel}</span>
                <span className="price-cadence">one-time payment</span>
              </div>
              <CardDescription>
                Unlock full interactive Spine 3.8 – 4.2 animation playback with no recurring subscription.
              </CardDescription>
            </CardHeader>
            <CardContent className="pro-tier-content">
              <ul className="pro-feature-list">
                {PRO_FEATURES.map((feature) => (
                  <li key={feature}>
                    <CheckCircle2 aria-hidden="true" size={15} />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="pro-tier-cta">
                {auth.isPaid ? (
                  <Button variant="secondary" className="w-full" disabled>
                    <Check aria-hidden="true" />
                    {auth.isUltra ? "Included with Pro Ultra" : "Pro Unlocked"}
                  </Button>
                ) : auth.clerkEnabled && auth.isSignedIn ? (
                  <a
                    href={config.kofiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kofi-link-btn"
                    aria-label={`Pay ${config.proPriceLabel} one-time on Ko-fi for Twixie Pro`}
                  >
                    <img src={kofiButtonSrc} alt={`Pay ${config.proPriceLabel} on Ko-fi`} className="kofi-button-img" />
                  </a>
                ) : (
                  <Button variant="outline" className="w-full" disabled>
                    <Lock aria-hidden="true" />
                    Sign in above to unlock ({config.proPriceLabel})
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className={`pro-tier-card is-ultra ${auth.isUltra ? "is-current-plan" : ""}`}>
            <CardHeader>
              <div className="pro-tier-header-row">
                <Badge variant="secondary" className="ultra-account-badge">
                  <Sparkles aria-hidden="true" size={12} />
                  Pro Ultra
                </Badge>
                <Badge variant="outline" className="ultra-pill-highlight">
                  {auth.isUltra ? "Active" : "Save $5/mo"}
                </Badge>
              </div>
              <CardTitle>Twixie Pro Ultra</CardTitle>
              <div className="pro-tier-price">
                <s className="price-original" aria-label={`Original price ${config.proUltraOriginalPriceLabel}`}>$30</s>
                <span className="price-amount">$25</span>
                <span className="price-cadence">/ month</span>
                <Badge variant="outline" className="price-discount-badge">Discount</Badge>
              </div>
              <CardDescription>
                Complete studio toolkit for Spine production exports, multi-bundle patch diffing, GLB meshes, and texture channels.
              </CardDescription>
            </CardHeader>
            <CardContent className="pro-tier-content">
              <ul className="pro-feature-list is-ultra-list">
                {ULTRA_FEATURES.map((feature) => (
                  <li key={feature}>
                    <Sparkles aria-hidden="true" size={14} />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="pro-tier-cta">
                {auth.isUltra ? (
                  <Button variant="secondary" className="w-full" onClick={onBack}>
                    <Check aria-hidden="true" />
                    Pro Ultra Active — Open Workspace
                  </Button>
                ) : auth.clerkEnabled && auth.isSignedIn ? (
                  <Button asChild className="w-full ultra-cta-btn">
                    <a
                      href={config.kofiUltraUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Subscribe to Twixie Pro Ultra for ${config.proUltraPriceLabel} on Ko-fi`}
                    >
                      <Sparkles aria-hidden="true" />
                      Get Pro Ultra — {config.proUltraPriceLabel}
                      <ExternalLink aria-hidden="true" size={13} />
                    </a>
                  </Button>
                ) : (
                  <Button variant="outline" className="w-full" disabled>
                    <Lock aria-hidden="true" />
                    Sign in above to subscribe ({config.proUltraPriceLabel})
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="pro-matrix-section" aria-label="Feature comparison">
          <h2>Compare plans</h2>
          <div className="pro-matrix-wrap">
            <table className="pro-matrix-table">
              <thead>
                <tr>
                  <th scope="col">Capability</th>
                  <th scope="col">Free</th>
                  <th scope="col">Pro ($4.99)</th>
                  <th scope="col" className="col-ultra-head">
                    Pro Ultra (<s className="price-original-inline">$30</s> $25/mo)
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td>{row.feature}</td>
                    <td className="matrix-val"><MatrixCell value={row.free} /></td>
                    <td className="matrix-val"><MatrixCell value={row.pro} /></td>
                    <td className="matrix-val col-ultra-cell"><MatrixCell value={row.ultra} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="pro-plans-footer">
          <p className="pro-timing-note">
            <Clock aria-hidden="true" size={13} />
            <span>Access is linked to your signed-in account metadata and may take a short time to activate after payment.</span>
          </p>
          <p className="pro-terms-line">
            By purchasing Pro or subscribing to Pro Ultra, you agree to the{" "}
            <button type="button" className="terms-link-btn" onClick={onOpenTerms}>
              Terms and Conditions
            </button>
            . All asset parsing and exports run locally in your browser.
          </p>
        </footer>
      </div>
    </main>
  );
}
