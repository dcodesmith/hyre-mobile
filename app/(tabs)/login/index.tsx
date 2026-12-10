import { AuthTextInput } from "@/components/auth/auth-text-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Text } from "@/components/ui/text";
import { PUBLIC_WEB_ORIGIN } from "@/constants/config";
import { pickRedirectToParam } from "@/lib/sign-in-redirect";
import { cn } from "@/lib/utils";
import { emailFormSchema } from "@/lib/validations/auth";
import { useAuthModal } from "@/providers/auth-modal-provider";
import { getAuthErrorMessage } from "@/services/auth";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import Animated, { SlideInUp } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import type { EmailFormValues } from "@/lib/validations/auth";

export default function LoginScreen() {
  const router = useRouter();
  const { redirectTo: redirectToParam } = useLocalSearchParams<{
    redirectTo?: string | string[];
  }>();
  const redirectTo = pickRedirectToParam(redirectToParam);
  const { requestLoginOtp } = useAuthModal();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<EmailFormValues>({
    resolver: zodResolver(emailFormSchema),
    defaultValues: {
      email: "",
      referralCode: "",
      acceptTerms: false,
    },
  });

  const onEmailSubmit = useCallback(
    async (data: EmailFormValues) => {
      setApiError(null);
      setIsSubmitting(true);
      try {
        await requestLoginOtp(data.email, data.referralCode);
        router.push({
          pathname: "/login/verify",
          params: {
            email: data.email,
            ...(redirectTo ? { redirectTo } : {}),
          },
        });
      } catch (err) {
        setApiError(getAuthErrorMessage(err));
      } finally {
        setIsSubmitting(false);
      }
    },
    [redirectTo, requestLoginOtp, router],
  );

  const openTerms = () => {
    if (isSubmitting) return;
    void Linking.openURL(`${PUBLIC_WEB_ORIGIN}/terms`);
  };
  const openPrivacy = () => {
    if (isSubmitting) return;
    void Linking.openURL(`${PUBLIC_WEB_ORIGIN}/privacy`);
  };

  return (
    <SafeAreaView
      className="flex-1 bg-white"
      edges={["top", "left", "right", "bottom"]}
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="flex-grow justify-center px-6 py-8"
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="always"
      >
        <Animated.View
          className="mx-auto w-full max-w-sm"
          entering={SlideInUp.duration(300)}
        >
          <View className="gap-4">
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <View>
                  <AuthTextInput
                    value={value}
                    onChangeText={(text) => {
                      setApiError(null);
                      onChange(text);
                    }}
                    onBlur={onBlur}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    spellCheck={false}
                    placeholder="Email address…"
                    editable={!isSubmitting}
                    accessibilityLabel="Email"
                    aria-invalid={Boolean(errors.email)}
                    invalid={Boolean(errors.email)}
                  />
                  {errors.email ? (
                    <Text selectable className="mt-1 text-sm text-red-500">
                      {errors.email.message}
                    </Text>
                  ) : null}
                </View>
              )}
            />

            <Controller
              control={control}
              name="referralCode"
              render={({ field: { onChange, onBlur, value } }) => (
                <View>
                  <AuthTextInput
                    value={value ?? ""}
                    onChangeText={(text) => {
                      setApiError(null);
                      onChange(text.toUpperCase());
                    }}
                    onBlur={onBlur}
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={8}
                    spellCheck={false}
                    placeholder="Referral code (optional)…"
                    editable={!isSubmitting}
                    accessibilityLabel="Referral code (optional)"
                    aria-invalid={Boolean(errors.referralCode)}
                    invalid={Boolean(errors.referralCode)}
                  />
                  {errors.referralCode ? (
                    <Text selectable className="mt-1 text-sm text-red-500">
                      {errors.referralCode.message}
                    </Text>
                  ) : null}
                </View>
              )}
            />

            <Controller
              control={control}
              name="acceptTerms"
              render={({ field: { onChange, value } }) => {
                const toggleAcceptTerms = () => {
                  if (isSubmitting) return;
                  setApiError(null);
                  onChange(!value);
                };
                const onAgreementLabelPress =
                  Platform.OS === "web" ? undefined : toggleAcceptTerms;

                return (
                  <View>
                    <View className="flex-row items-start gap-2.5 py-1">
                      <Checkbox
                        id="accept-terms"
                        nativeID="accept-terms"
                        checked={value}
                        disabled={isSubmitting}
                        hitSlop={{ top: 12, bottom: 12, left: 16, right: 12 }}
                        onCheckedChange={(checked) => {
                          if (isSubmitting) return;
                          setApiError(null);
                          onChange(checked === true);
                        }}
                        accessibilityLabel="I agree to Tripdly's Terms of Service and Privacy Policy"
                        className={cn(
                          "mt-0.5 rounded-[2px] shadow-none",
                          value
                            ? "border-neutral-900 bg-neutral-900"
                            : "border-neutral-400 bg-white",
                          errors.acceptTerms && "border-red-500",
                        )}
                        checkedClassName="border-neutral-900"
                        indicatorClassName="bg-neutral-900"
                        iconClassName="text-white"
                      />
                      <View className="flex-1 flex-row flex-wrap items-center gap-x-1">
                        <Label
                          htmlFor="accept-terms"
                          disabled={isSubmitting}
                          onPress={onAgreementLabelPress}
                          className="font-normal text-sm leading-5 text-neutral-600"
                        >
                          I agree to Tripdly&apos;s
                        </Label>
                        <Pressable
                          disabled={isSubmitting}
                          onPress={openTerms}
                          accessibilityRole="link"
                          hitSlop={4}
                          className={cn(isSubmitting && "opacity-50")}
                        >
                          <Text className="text-sm leading-5 text-neutral-600 underline">
                            Terms
                          </Text>
                        </Pressable>
                        <Label
                          htmlFor="accept-terms"
                          disabled={isSubmitting}
                          onPress={onAgreementLabelPress}
                          className="font-normal text-sm leading-5 text-neutral-600"
                        >
                          and
                        </Label>
                        <Pressable
                          disabled={isSubmitting}
                          onPress={openPrivacy}
                          accessibilityRole="link"
                          hitSlop={4}
                          className={cn(isSubmitting && "opacity-50")}
                        >
                          <Text className="text-sm leading-5 text-neutral-600 underline">
                            Privacy Policy
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                    {errors.acceptTerms ? (
                      <Text selectable className="mt-1 text-sm text-red-500">
                        {errors.acceptTerms.message}
                      </Text>
                    ) : null}
                  </View>
                );
              }}
            />

            {apiError ? (
              <Text selectable className="mt-1 text-sm text-red-500">
                {apiError}
              </Text>
            ) : null}

            <Button
              className="h-12 w-full rounded-md bg-neutral-900"
              accessibilityLabel={
                isSubmitting
                  ? "Sending verification code"
                  : "Send verification code"
              }
              onPress={handleSubmit(onEmailSubmit)}
              disabled={isSubmitting}
            >
              <Text className="text-sm font-medium text-white">
                {isSubmitting ? "Sending code…" : "Send verification code"}
              </Text>
            </Button>

            <View className="flex-row flex-wrap items-center justify-center gap-1">
              <Text className="text-sm text-neutral-600">
                Booked as a guest?
              </Text>
              <Link href="/bookings/lookup" asChild>
                <Pressable accessibilityRole="link">
                  <Text className="text-sm font-medium text-neutral-900 underline">
                    Find your booking
                  </Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}
