import test from "node:test";
import assert from "node:assert/strict";

import { resolveClerkProxyUrl, resolveConfig } from "../src/lib/config.ts";
import { resolveAccountEntitlements } from "../src/lib/entitlements.ts";

test("resolveConfig validates NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and Ko-fi URLs", () => {
  const validConfig = resolveConfig({
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_vercel123"
  });
  assert.equal(validConfig.clerkEnabled, true);
  assert.equal(validConfig.clerkKeyError, null);
  assert.equal(validConfig.clerkPublishableKey, "pk_live_vercel123");
  assert.equal(validConfig.kofiUrl, "https://ko-fi.com/twixies");
  assert.equal(validConfig.kofiUltraUrl, "https://ko-fi.com/twixies/tiers");
  assert.equal(validConfig.proPriceLabel, "$4.99");
  assert.equal(validConfig.proUltraPriceLabel, "$25/month");
  assert.equal(validConfig.proUltraOriginalPriceLabel, "$30/month");

  const customUltraConfig = resolveConfig({
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_vercel123",
    VITE_KOFI_URL: "https://ko-fi.com/custom",
    VITE_KOFI_ULTRA_URL: "https://ko-fi.com/custom/ultra"
  });
  assert.equal(customUltraConfig.kofiUrl, "https://ko-fi.com/custom");
  assert.equal(customUltraConfig.kofiUltraUrl, "https://ko-fi.com/custom/ultra");

  const missingConfig = resolveConfig({});
  assert.equal(missingConfig.clerkEnabled, false);
  assert.match(missingConfig.clerkKeyError ?? "", /NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/);

  const invalidConfig = resolveConfig({
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "sk_test_not_publishable"
  });
  assert.equal(invalidConfig.clerkEnabled, false);
  assert.match(invalidConfig.clerkKeyError ?? "", /pk_/);
});

test("resolveAccountEntitlements maps free, Pro, and Pro Ultra metadata", () => {
  assert.deepEqual(resolveAccountEntitlements(null), { tier: "free", isPaid: false, isUltra: false });
  assert.deepEqual(resolveAccountEntitlements({ paid: false }), { tier: "free", isPaid: false, isUltra: false });
  assert.deepEqual(resolveAccountEntitlements({ paid: true }), { tier: "pro", isPaid: true, isUltra: false });
  assert.deepEqual(resolveAccountEntitlements({ plan: "pro" }), { tier: "pro", isPaid: true, isUltra: false });
  assert.deepEqual(resolveAccountEntitlements({ ultra: true }), { tier: "ultra", isPaid: true, isUltra: true });
  assert.deepEqual(resolveAccountEntitlements({ plan: "pro_ultra" }), { tier: "ultra", isPaid: true, isUltra: true });
  assert.deepEqual(resolveAccountEntitlements({ tier: "ultra" }), { tier: "ultra", isPaid: true, isUltra: true });
});

test("resolveClerkProxyUrl enables /__clerk only for live keys on *.vercel.app", () => {
  assert.equal(
    resolveClerkProxyUrl("pk_live_abc", { hostname: "twixies.vercel.app", origin: "https://twixies.vercel.app" }),
    "https://twixies.vercel.app/__clerk"
  );
  assert.equal(
    resolveClerkProxyUrl("pk_test_abc", { hostname: "twixies.vercel.app", origin: "https://twixies.vercel.app" }),
    undefined
  );
  assert.equal(
    resolveClerkProxyUrl("pk_live_abc", { hostname: "localhost", origin: "http://localhost:5173" }),
    undefined
  );
});
