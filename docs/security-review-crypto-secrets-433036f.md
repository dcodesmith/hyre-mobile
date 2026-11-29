# Crypto / Secrets / Infrastructure Security Review

**Target:** `/agent/repos/hyre-mobile` @ `433036f76d3f1a66e50518928a800c5ce472837d`  
**Scope:** FILE-READ+TRACE review of credentials, token storage/transport, URL schemes, ATS/cleartext, Sentry PII, CI, EAS origin pinning, weak crypto  
**Severity floor:** MEDIUM+ only (exploitable with complete attack chain)

No secret values are reproduced in this document — only variable/key names and file paths.

---

## 1. Validated MEDIUM+ findings

### Finding 1 — MEDIUM: Guest booking bearer token sent in GET query string

| Field | Detail |
| --- | --- |
| Severity | **MEDIUM** |
| CWE | CWE-598 (Query String in GET contains sensitive information) |
| Evidence | `services/guest-booking-access.ts:69-72` |
| Related | `hooks/use-booking-detail-access.ts:146-164` (refetch path reuses the same helper); `app/bookings/guest.tsx:40-42` (initial exchange) |

**Evidence**

```69:72:services/guest-booking-access.ts
export const fetchGuestBooking = (token: string, init?: RequestInit) =>
  getJson<GuestBookingDetailsResponse>(
    `${GUEST_ACCESS_ENDPOINT}?token=${encodeURIComponent(token)}`,
    { ...init, credentials: "omit" },
  );
```

Contrast: receipt download for the same guest capability correctly uses a header (`X-Guest-Booking-Token`) in `services/booking-receipt.ts:44-48`.

**Attack path**

1. Guest requests an access link (`POST /api/bookings/guest-access`); UI states the link is valid for ~15 minutes (`app/bookings/lookup.tsx:80-83`).
2. App exchanges/refetches booking detail via `fetchGuestBooking`, putting the bearer capability token in the request URL query string.
3. Token appears in intermediary artifacts that commonly retain full request URLs: reverse-proxy/CDN/WAF access logs, APM/HTTP client traces, shared corporate proxies, and (on web) browser history.
4. Attacker with read access to those logs (compromised log sink, overly broad log access, support dump) copies `token`.
5. Attacker replays `GET /api/bookings/guest-access?token=…` within the token lifetime.

**Impact**

Unauthenticated read of guest booking PII for the token window, including chauffeur `phoneNumber`, pickup/return locations, flight number, amounts, and booking reference (`services/guest-booking-access.ts:17-57`). Not full account takeover, but direct sensitive-data exposure with a complete, low-skill chain once logs are reachable.

**Remediation (guidance only)**

Move the guest token to a header (same pattern as `X-Guest-Booking-Token` / `X-Payment-Status-Token`) or a one-time POST exchange that returns a short-lived session without re-sending the secret in URLs.

---

### Finding 2 — MEDIUM: Capability token accepted via unverified custom URL scheme

| Field | Detail |
| --- | --- |
| Severity | **MEDIUM** |
| CWE | CWE-939 (Improper Authorization in Handler for Custom URL Scheme) |
| Evidence | `app.config.js:41` (scheme `hyremobile`); `app/bookings/guest.tsx:22-25,40-54`; no `associatedDomains` / Android App Link `intentFilters` anywhere in repo |

**Evidence**

- Custom scheme registered with no verified App Links / Universal Links configuration (`app.config.js:41`; grep across configs shows no `associatedDomains` / `intentFilters` / `autoVerify`).
- Guest exchange screen treats the deep-link `token` query param as a bearer secret and persists it:

```22:54:app/bookings/guest.tsx
  const { token: tokenParam } = useLocalSearchParams<{
    token?: string | string[];
  }>();
  const token = Array.isArray(tokenParam) ? tokenParam[0] : tokenParam;
  // ...
        const booking = await fetchGuestBooking(token, {
          signal: controller.signal,
        });
        // ...
        await saveGuestBookingSession({
          bookingId: booking.bookingId,
          token,
          accessExpiresAt: booking.accessExpiresAt,
        });
```

**Attack path**

1. Access emails (or any share) deliver or redirect to a `hyremobile://bookings/guest?token=…` style link, or an attacker lures the user to open such a link.
2. On Android, a malicious app registers the same custom scheme (schemes are not ownership-verified without App Links).
3. OS delivers the intent to the malicious app (or the user picks it); attacker reads `token` from the URI.
4. Attacker calls the guest-access API with that token (Finding 1 helper or equivalent) and obtains booking PII.

**Impact**

Theft of the guest booking capability token → same PII exposure as Finding 1, without needing log access. Severity assumes production access links can target (or redirect into) the custom scheme; the mobile client is explicitly built to consume bearer tokens from that unverified channel, and Universal Links are not configured as a mitigator.

**Remediation (guidance only)**

Prefer HTTPS App Links / Universal Links with `autoVerify` / `associatedDomains`; avoid putting bearer tokens in custom-scheme URLs; exchange via a server-mediated one-time code on a verified https origin.

---

## 2. Strongest discarded candidates (≤LOW / not exploitable here)

| Candidate | Why discarded |
| --- | --- |
| Firebase `API_KEY` / `current_key` in `GoogleService-Info.plist` and `google-services.json` | Standard mobile client identifiers for FCM/Firebase; not private server secrets. Abuse requires unrestricted Google Cloud API key config outside this repo — not evidenced here. |
| Auth token in `localStorage` on web (`storage/auth-token.ts:38`) | Native path uses SecureStore. Web `localStorage` is XSS-dependent; no XSS chain validated in this review. |
| Payment status / extension sessions | Stored via SecureStore (native); payment status sent as `X-Payment-Status-Token` header (`services/booking-payment.ts:94-101`), not query string. |
| Sentry PII / token leakage | `sendDefaultPii: false`; `beforeSend` clears `user` and strips request URL query/fragment; breadcrumbs strip `url`/`from`/`to` (`lib/telemetry.ts:47-80`, `lib/telemetry-policy.ts:68-69`). |
| ATS / cleartext | No `NSAllowsArbitraryLoads`. `NSAllowsLocalNetworking` gated off for production (`app.config.js:57-61`). No `usesCleartextTraffic: true`. |
| CI secrets / `pull_request_target` | `.github/workflows/ci.yml` uses `pull_request` + `push` to `main`, `permissions: contents: read`, no secret exfiltration steps. |
| EAS preview/prod API pinning | `eas.json` isolates preview vs production API/`TRUSTED_ORIGIN`; production workflow verifies production API health and requires approval (`.eas/workflows/production.yml`). |
| `Math.random` | Only fallback for Places autocomplete session IDs (`components/ui/address-autocomplete-input.tsx:20-24`), not auth/capability tokens. Idempotency uses `expo-crypto` `randomUUID`. |
| Hardcoded private keys / `SENTRY_AUTH_TOKEN` / server secrets | Not present in source; `.env.example` documents env-only secrets; no PEM/JWT/private key material committed. |
| Payment callback custom-scheme (`Linking.createURL`) | Callback carries `tx_ref` / `transaction_id`; guest confirmation still requires `paymentStatusToken` from SecureStore. Incomplete takeover chain vs guest bearer token. |
| Leftover `com.anonymous.hyremobile` client in `google-services.json` | Config hygiene; not a credential disclosure by itself. |

---

## 3. Citation index

| Topic | Citations |
| --- | --- |
| Guest token in GET | `services/guest-booking-access.ts:69-72`, `hooks/use-booking-detail-access.ts:146-164`, `app/bookings/guest.tsx:40-42` |
| Safer guest header pattern | `services/booking-receipt.ts:44-48` |
| Custom scheme / no App Links | `app.config.js:41`, `app/bookings/guest.tsx:22-25`, absence of `associatedDomains`/`intentFilters` |
| SecureStore auth (native) | `storage/auth-token.ts:32-35` |
| Payment token header | `services/booking-payment.ts:94-101`, `storage/payment-status-token.ts` |
| Sentry scrubbing | `lib/telemetry.ts:47-80`, `lib/telemetry-policy.ts:68-69` |
| ATS gating | `app.config.js:57-61` |
| CI posture | `.github/workflows/ci.yml:3-14` |
| EAS origin isolation | `eas.json:20-36`, `lib/deployment-config.test.mjs:8-25` |

---

## Verdict

**Two MEDIUM findings** with complete attack chains around guest booking capability tokens (URL query transport + unverified custom-scheme deep links). No CRITICAL findings in scope. Hardcoded server secrets, ATS bypass, Sentry token leakage, CI `pull_request_target`, EAS origin mix-ups, and weak auth crypto were **not** validated as MEDIUM+.
