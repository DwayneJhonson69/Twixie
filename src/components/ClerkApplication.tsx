import { ClerkProvider, useUser } from "@clerk/react";
import { shadcn } from "@clerk/ui/themes";
import "@clerk/ui/themes/shadcn.css";
import App from "@/App";
import { config, resolveClerkProxyUrl } from "@/lib/config";
import { resolveAccountEntitlements } from "@/lib/entitlements";
import type { AuthState } from "@/types";

function ClerkAuthBridge() {
  const { isLoaded, isSignedIn, user } = useUser();
  const entitlements = resolveAccountEntitlements(user?.publicMetadata);

  const auth: AuthState = {
    clerkEnabled: true,
    isLoaded,
    isSignedIn: Boolean(isSignedIn),
    isPaid: entitlements.isPaid,
    isUltra: entitlements.isUltra,
    tier: entitlements.tier,
    userEmail: user?.primaryEmailAddress?.emailAddress ?? null,
    refreshAccess: user
      ? async () => {
          await user.reload();
        }
      : null,
  };

  return <App auth={auth} />;
}

export default function ClerkApplication() {
  if (!config.clerkEnabled) {
    throw new Error("ClerkApplication requires a valid publishable key.");
  }

  const proxyUrl = resolveClerkProxyUrl(
    config.clerkPublishableKey,
    typeof window !== "undefined" ? window.location : undefined,
  );

  return (
    <ClerkProvider
      publishableKey={config.clerkPublishableKey}
      proxyUrl={proxyUrl}
      appearance={{ theme: shadcn }}
    >
      <ClerkAuthBridge />
    </ClerkProvider>
  );
}
