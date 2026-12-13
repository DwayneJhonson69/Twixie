import {
  ClerkLoaded,
  ClerkLoading,
  Show,
  SignInButton,
  SignOutButton,
  SignUpButton,
  UserButton,
  useUser,
} from "@clerk/react";
import { Crown, LogOut, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolveAccountEntitlements } from "@/lib/entitlements";

interface ClerkAuthButtonsProps {
  onOpenProPlans: () => void;
}

function PlanAccountBadge({ onOpenProPlans }: { onOpenProPlans: () => void }) {
  const { user } = useUser();
  const { isPaid, isUltra } = resolveAccountEntitlements(user?.publicMetadata);
  if (!isPaid) return null;

  return (
    <button
      type="button"
      className="account-plan-badge-btn"
      onClick={onOpenProPlans}
      title={isUltra ? "Twixie Pro Ultra active — view plan details" : "Twixie Pro active — view plans & Ultra upgrade"}
    >
      <Badge className={isUltra ? "ultra-account-badge" : "pro-account-badge"} variant="secondary">
        {isUltra ? <Sparkles aria-hidden="true" size={12} /> : <Crown aria-hidden="true" size={12} />}
        {isUltra ? "Pro Ultra" : "Pro"}
      </Badge>
    </button>
  );
}

export default function ClerkAuthButtons({ onOpenProPlans }: ClerkAuthButtonsProps) {
  return (
    <div className="auth-controls" aria-label="Account controls">
      <ClerkLoading>
        <span className="auth-loading" aria-label="Loading account controls" />
      </ClerkLoading>
      <ClerkLoaded>
        <Show when="signed-out">
          <SignInButton mode="modal">
            <Button variant="ghost" size="sm">Sign in</Button>
          </SignInButton>
          <SignUpButton mode="modal">
            <Button size="sm">Sign up</Button>
          </SignUpButton>
        </Show>
        <Show when="signed-in">
          <PlanAccountBadge onOpenProPlans={onOpenProPlans} />
          <UserButton appearance={{ elements: { avatarBox: "size-8" } }} />
          <SignOutButton redirectUrl={import.meta.env.BASE_URL}>
            <Button variant="outline" size="sm" aria-label="Sign out">
              <LogOut aria-hidden="true" />
              Sign out
            </Button>
          </SignOutButton>
        </Show>
      </ClerkLoaded>
    </div>
  );
}
