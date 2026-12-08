import type { CarBookingFormReturn } from "@/hooks/use-car-booking-form";
import { useAirportTripDuration } from "@/hooks/use-airport-trip-duration";
import { useFlightSearch } from "@/hooks/use-flight-search";
import {
  composeAirportPickupAddress,
  deriveAirportPickupWindow,
  formatLagosDateOnly,
  getFlightArrivalTime,
  isCompleteFlightNumber,
  normalizeFlightNumber,
  type AirportTripEstimation,
} from "@/lib/airport-pickup";
import { AIRPORT_PICKUP_BOOKING_TYPE } from "@/lib/booking-types";
import {
  getFlightSearchErrorMessage,
  type ValidatedFlight,
} from "@/services/flights";
import { useCallback, useEffect, useRef, useState } from "react";

const FLIGHT_SEARCH_DEBOUNCE_MS = 500;

type UseAirportPickupBookingArgs = {
  booking: CarBookingFormReturn;
};

export type UseAirportPickupBookingReturn = {
  validatedFlight: ValidatedFlight | null;
  flightError: string | null;
  flightWarning: string | null;
  isValidatingFlight: boolean;
  isCalculatingDuration: boolean;
  hasValidatedFlight: boolean;
  tripEstimation: AirportTripEstimation | null;
  tripError: string | null;
  handleDropOffAddressSelected: (address: string) => Promise<void>;
};

/**
 * Airport pickup on car detail: Query-backed flight validation, form autofill,
 * and drop-off → booking-window derivation.
 */
export function useAirportPickupBooking(
  args: UseAirportPickupBookingArgs,
): UseAirportPickupBookingReturn {
  const { booking } = args;
  const { values, form } = booking;
  const { setValue } = form;

  const isAirport = values.bookingType === AIRPORT_PICKUP_BOOKING_TYPE;
  const flightNumber = normalizeFlightNumber(values.flightNumber);
  const [debouncedFlightNumber, setDebouncedFlightNumber] =
    useState(flightNumber);

  useEffect(() => {
    if (!isAirport || !isCompleteFlightNumber(flightNumber)) {
      setDebouncedFlightNumber("");
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedFlightNumber(flightNumber);
    }, FLIGHT_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [isAirport, flightNumber]);

  const fromKey = values.fromDate ? formatLagosDateOnly(values.fromDate) : "";
  const hasDerivedWindow =
    Boolean(values.pickupTime?.trim()) &&
    Boolean(
      values.fromDate &&
        values.toDate &&
        values.toDate.getTime() > values.fromDate.getTime(),
    );

  // Freeze search date once a valid window is derived so overnight from/to edits
  // don't change the query key and drop cached flight data.
  const searchDateRef = useRef("");
  if (!hasDerivedWindow && fromKey) {
    searchDateRef.current = fromKey;
  }
  if (!flightNumber || !fromKey) {
    searchDateRef.current = "";
  }
  const searchDate = searchDateRef.current;

  const flightQuery = useFlightSearch({
    flightNumber: debouncedFlightNumber,
    date: searchDate,
    enabled:
      isAirport &&
      !hasDerivedWindow &&
      isCompleteFlightNumber(debouncedFlightNumber),
  });

  const { mutateAsync: fetchTripDuration, isPending: isCalculatingDuration } =
    useAirportTripDuration();
  const validatedFlight = flightQuery.data?.flight ?? null;
  const autofilledFlightIdRef = useRef<string | null>(null);
  const durationRequestIdRef = useRef(0);
  const [tripEstimation, setTripEstimation] =
    useState<AirportTripEstimation | null>(null);
  const [tripError, setTripError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAirport || !validatedFlight) {
      setTripEstimation(null);
      setTripError(null);
    }
  }, [isAirport, validatedFlight]);

  const applyWindowForDropOff = useCallback(
    async (address: string) => {
      const flight = validatedFlight;
      if (!isAirport || !flight) return;

      const trimmed = address.trim();
      const requestId = ++durationRequestIdRef.current;
      if (!trimmed) {
        setTripEstimation(null);
        setTripError(null);
        setValue("pickupTime", undefined, { shouldValidate: false });
        return;
      }

      setTripError(null);
      try {
        const duration = await fetchTripDuration(trimmed);
        if (durationRequestIdRef.current !== requestId) return;

        const arrivalTime = getFlightArrivalTime(flight);
        const window = deriveAirportPickupWindow(
          arrivalTime,
          duration.durationMinutes,
        );
        setTripEstimation({
          durationMinutes: duration.durationMinutes,
          distanceMeters: duration.distanceMeters,
          isEstimate: duration.isEstimate,
          estimatedArrivalIso: arrivalTime.toISOString(),
        });
        setValue("from", window.startDate, { shouldValidate: false });
        setValue("to", window.endDate, { shouldValidate: false });
        setValue("pickupTime", window.pickupTime, { shouldValidate: false });
        form.clearErrors("dropOffAddress");
      } catch {
        if (durationRequestIdRef.current !== requestId) return;

        setTripEstimation(null);
        setTripError(
          "We couldn't calculate this trip. Check the drop-off address and try again.",
        );
        setValue("pickupTime", undefined, { shouldValidate: false });
      }
    },
    [isAirport, validatedFlight, setValue, fetchTripDuration, form],
  );

  // Form sync only: write pickup address when a new flight resolves.
  useEffect(() => {
    if (!isAirport || !validatedFlight) {
      autofilledFlightIdRef.current = null;
      return;
    }
    if (autofilledFlightIdRef.current === validatedFlight.flightId) return;

    autofilledFlightIdRef.current = validatedFlight.flightId;
    setValue("pickupAddress", composeAirportPickupAddress(validatedFlight), {
      shouldValidate: true,
    });
    setValue("sameLocation", false, { shouldValidate: true });

    const existingDropOff = values.dropOffAddress?.trim();
    if (existingDropOff) {
      (async () => {
        try {
          await applyWindowForDropOff(existingDropOff);
        } catch {
          // applyWindowForDropOff already clears pickupTime on failure
        }
      })();
    }
  }, [
    isAirport,
    validatedFlight,
    setValue,
    values.dropOffAddress,
    applyWindowForDropOff,
  ]);

  return {
    validatedFlight,
    flightError: flightQuery.isError
      ? getFlightSearchErrorMessage(flightQuery.error)
      : null,
    flightWarning: validatedFlight?.warning ?? null,
    isValidatingFlight: flightQuery.isFetching,
    isCalculatingDuration,
    hasValidatedFlight: validatedFlight != null,
    tripEstimation,
    tripError,
    handleDropOffAddressSelected: applyWindowForDropOff,
  };
}
