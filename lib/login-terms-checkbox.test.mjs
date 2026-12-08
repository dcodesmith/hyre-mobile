import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const loginSource = readFileSync(
  new URL("../app/(tabs)/login/index.tsx", import.meta.url),
  "utf8",
);
const configSource = readFileSync(
  new URL("../constants/config.ts", import.meta.url),
  "utf8",
);

test("login terms checkbox owns its own press with bounded hitSlop and dark-mode contrast", () => {
  assert.doesNotMatch(loginSource, /pointerEvents="none"/);
  assert.match(loginSource, /id="accept-terms"/);
  assert.match(loginSource, /nativeID="accept-terms"/);
  assert.match(loginSource, /hitSlop=\{\{\s*top:\s*12,\s*bottom:\s*12,\s*left:\s*16,\s*right:\s*12\s*\}\}/);
  assert.match(loginSource, /iconClassName="text-white"/);
  assert.match(loginSource, /onCheckedChange=\{\(checked\) => \{/);
});

test("login agreement labels and legal links are accessible and disabled while submitting", () => {
  assert.match(loginSource, /<Label[\s\S]*htmlFor="accept-terms"[\s\S]*disabled=\{isSubmitting\}/);
  assert.match(loginSource, /accessibilityRole="link"/);
  assert.match(loginSource, /onPress=\{openTerms\}/);
  assert.match(loginSource, /onPress=\{openPrivacy\}/);
  assert.doesNotMatch(loginSource, /event\.stopPropagation\(\)/);
});

test("login legal links open PUBLIC_WEB_ORIGIN on tripdly.com instead of API_BASE_URL", () => {
  assert.match(loginSource, /Linking\.openURL\(`\$\{PUBLIC_WEB_ORIGIN\}\/terms`\)/);
  assert.match(loginSource, /Linking\.openURL\(`\$\{PUBLIC_WEB_ORIGIN\}\/privacy`\)/);
  assert.doesNotMatch(loginSource, /API_BASE_URL/);
  assert.match(
    configSource,
    /DEFAULT_PUBLIC_WEB_ORIGIN = "https:\/\/tripdly\.com"/,
  );
  assert.doesNotMatch(configSource, /tripidly\.com/);
});
