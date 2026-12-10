import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

const requestOtpCalls = [];
const verifyOtpCalls = [];

let reducerHookIndex = 0;
let reducerStates = [];

mock.module("react", {
  namedExports: {
    useCallback: (fn) => fn,
    useEffect: () => undefined,
    useMemo: (fn) => fn(),
    useRef: (initial) => ({ current: initial }),
    useReducer: (reducer, initial) => {
      const idx = reducerHookIndex++;
      if (!(idx in reducerStates)) {
        reducerStates[idx] = initial;
      }
      const dispatch = (action) => {
        reducerStates[idx] = reducer(reducerStates[idx], action);
      };
      return [reducerStates[idx], dispatch];
    },
  },
});

mock.module("react-hook-form", {
  namedExports: {
    useForm: () => ({
      control: {},
      handleSubmit: (fn) => fn,
      watch: () => "",
      setValue: () => undefined,
      reset: () => undefined,
      formState: { errors: {} },
    }),
  },
});

mock.module("@hookform/resolvers/zod", {
  namedExports: {
    zodResolver: () => () => ({}),
  },
});

mock.module("@tanstack/react-query", {
  namedExports: {
    useQueryClient: () => ({
      clear: () => undefined,
      removeQueries: () => undefined,
    }),
  },
});

mock.module("expo-router", {
  namedExports: {
    usePathname: () => "/login",
    useRouter: () => ({
      replace: () => undefined,
      back: () => undefined,
      canGoBack: () => false,
    }),
  },
});

mock.module("@/hooks/use-push-notifications", {
  namedExports: {
    usePushNotifications: () => ({
      revokeRegisteredPushToken: async () => undefined,
    }),
  },
});

mock.module("@/lib/auth-session-events", {
  namedExports: {
    setAuthSessionInvalidationHandler: () => () => undefined,
  },
});

mock.module("@/lib/telemetry", {
  namedExports: {
    reportHandledException: () => undefined,
  },
});

mock.module("@/storage/auth-token", {
  namedExports: {
    deleteSavedAuthToken: async () => undefined,
    getSavedAuthToken: async () => null,
    saveAuthToken: async () => undefined,
  },
});

mock.module("@/storage/extension-payment-session", {
  namedExports: {
    clearExtensionPaymentSession: async () => undefined,
  },
});

mock.module("@/storage/guest-booking-session", {
  namedExports: {
    clearGuestBookingSession: async () => undefined,
  },
});

mock.module("@/storage/payment-status-token", {
  namedExports: {
    deleteAllPaymentStatusTokens: async () => undefined,
  },
});

mock.module("@/services/auth", {
  namedExports: {
    AUTH_DEFAULTS: { role: "user", otpType: "sign-in" },
    fetchCurrentUser: async () => ({
      id: "user-1",
      email: "ada@example.com",
      roles: ["user"],
      name: null,
      phoneNumber: null,
      city: null,
      address: null,
      marketingConsent: false,
      phoneVerified: true,
    }),
    getAuthErrorMessage: (err, fallback = "error") =>
      err instanceof Error ? err.message : fallback,
    logout: async () => undefined,
    requestOtp: async (...args) => {
      requestOtpCalls.push(args);
      return { success: true };
    },
    verifyOtp: async (payload) => {
      verifyOtpCalls.push(payload);
      return {
        token: "session-token",
        user: {
          id: "user-1",
          email: payload.email,
          roles: ["user"],
          name: null,
          phoneNumber: null,
          city: null,
          address: null,
          marketingConsent: false,
          phoneVerified: true,
        },
      };
    },
  },
});

const { useAuthModalController } = await import(
  "../providers/use-auth-modal-controller.ts"
);

test("useAuthModalController forwards referralCode on OTP request and OTP verification, and clears it when blank", async () => {
  requestOtpCalls.length = 0;
  verifyOtpCalls.length = 0;
  reducerStates = [];

  reducerHookIndex = 0;
  let controller = useAuthModalController();
  await controller.modalContextValue.requestLoginOtp(
    "ada@example.com",
    " abcd2345 ",
  );

  assert.deepEqual(requestOtpCalls[0], ["ada@example.com", "user", "ABCD2345"]);

  reducerHookIndex = 0;
  controller = useAuthModalController();
  assert.equal(controller.modalContextValue.pendingReferralCode, "ABCD2345");

  controller.modalContextValue.openLoginModal();
  reducerHookIndex = 0;
  controller = useAuthModalController();
  assert.equal(controller.modalContextValue.pendingEmail, "ada@example.com");
  assert.equal(controller.modalContextValue.pendingReferralCode, "ABCD2345");

  await controller.modalContextValue.verifyLoginOtp("123456");
  assert.deepEqual(verifyOtpCalls[0], {
    email: "ada@example.com",
    otpCode: "123456",
    role: "user",
    referralCode: "ABCD2345",
  });

  reducerHookIndex = 0;
  controller = useAuthModalController();
  assert.equal(controller.modalContextValue.pendingReferralCode, null);

  await controller.modalContextValue.requestLoginOtp("ada@example.com", "   ");
  assert.deepEqual(requestOtpCalls[1], ["ada@example.com", "user", undefined]);

  reducerHookIndex = 0;
  controller = useAuthModalController();
  assert.equal(controller.modalContextValue.pendingReferralCode, null);

  await controller.modalContextValue.verifyLoginOtp("654321");
  assert.deepEqual(verifyOtpCalls[1], {
    email: "ada@example.com",
    otpCode: "654321",
    role: "user",
  });
  assert.equal(Object.hasOwn(verifyOtpCalls[1], "referralCode"), false);
});

test("login and verify screens forward referralCode on submit and resend", () => {
  const loginSource = readFileSync(
    new URL("../app/(tabs)/login/index.tsx", import.meta.url),
    "utf8",
  );
  const verifySource = readFileSync(
    new URL("../app/(tabs)/login/verify.tsx", import.meta.url),
    "utf8",
  );

  assert.match(loginSource, /requestLoginOtp\(data\.email,\s*data\.referralCode\)/);
  assert.match(verifySource, /pendingReferralCode/);
  assert.match(
    verifySource,
    /requestLoginOtp\(email,\s*pendingReferralCode\s*\?\?\s*undefined\)/,
  );
});
