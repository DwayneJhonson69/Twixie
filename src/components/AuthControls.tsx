import { lazy, Suspense } from "react";
import { ShieldAlert } from "lucide-react";

const ClerkAuthButtons = lazy(() => import("./ClerkAuthButtons"));

interface AuthControlsProps {
  error: string | null;
  onOpenProPlans: () => void;
}

export function AuthControls({ error, onOpenProPlans }: AuthControlsProps) {
  if (error) {
    return (
      <details className="auth-setup">
        <summary aria-label={error}>
          <ShieldAlert aria-hidden="true" size={15} />
          <span>Auth setup</span>
        </summary>
        <p>{error}</p>
      </details>
    );
  }

  return (
    <Suspense fallback={<span className="auth-loading" aria-label="Loading account controls" />}>
      <ClerkAuthButtons onOpenProPlans={onOpenProPlans} />
    </Suspense>
  );
}
