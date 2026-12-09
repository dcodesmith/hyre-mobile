import dayjs from "dayjs";

import {
  AIRPORT_PICKUP_BOOKING_TYPE,
  type BookingType,
  DAY_BOOKING_TYPE,
  FULL_DAY_BOOKING_TYPE,
  NIGHT_BOOKING_TYPE,
} from "./booking-types";

// Africa/Lagos observes WAT (UTC+1) year-round with no DST.
const LAGOS_UTC_OFFSET_MS = 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function getLagosParts(date: Date) {
  const lagos = new Date(date.getTime() + LAGOS_UTC_OFFSET_MS);
  return {
    year: lagos.getUTCFullYear(),
    month: lagos.getUTCMonth(),
    day: lagos.getUTCDate(),
    hour: lagos.getUTCHours(),
    minute: lagos.getUTCMinutes(),
  };
}

function lagosDateAt(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
): Date {
  return new Date(
    Date.UTC(year, month, day, hour, minute, 0, 0) - LAGOS_UTC_OFFSET_MS,
  );
}

function calendarDayDiff(start: Date, end: Date): number {
  const startUtc = Date.UTC(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
  );
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

/** Converts a UTC instant (e.g. API `booking.startDate`) to a local calendar-day Date matching Africa/Lagos. */
export function toLagosCalendarDate(date: Date): Date {
  if (Number.isNaN(date.getTime())) {
    return date;
  }
  const { year, month, day } = getLagosParts(date);
  return new Date(year, month, day);
}

/** Checks whether a Lagos pickup hour on `selectedDate` (calendar day) has passed relative to `now` in Africa/Lagos. */
export function hasTimePassed(
  selectedDate: Date,
  hour: number,
  now: Date = new Date(),
): boolean {
  const lagosNow = getLagosParts(now);
  const selectedDay = Date.UTC(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate(),
  );
  const todayInLagos = Date.UTC(lagosNow.year, lagosNow.month, lagosNow.day);

  if (Number.isNaN(selectedDay) || selectedDay > todayInLagos) {
    return false;
  }
  if (selectedDay < todayInLagos) {
    return true;
  }
  return lagosNow.hour >= hour;
}

function hasPassedCutoff(
  lagos: { hour: number; minute: number },
  cutoffHour: number,
): boolean {
  if (lagos.hour > cutoffHour) {
    return true;
  }
  return lagos.hour === cutoffHour && lagos.minute > 0;
}

/**
 * Calculates the minimum selectable "From" date based on Africa/Lagos booking type windows.
 * - DAY: same-day bookings allowed until 11:00 AM WAT (inclusive), then next day
 * - FULL_DAY: same-day bookings allowed until 11:00 PM WAT (inclusive), then next day
 * - Others: same-day allowed
 */
export function getFromDateMinDate(
  bookingType: BookingType,
  now: Date = new Date(),
): Date {
  const lagos = getLagosParts(now);
  const addDays =
    (bookingType === DAY_BOOKING_TYPE && hasPassedCutoff(lagos, 11)) ||
    (bookingType === FULL_DAY_BOOKING_TYPE && hasPassedCutoff(lagos, 23))
      ? 1
      : 0;

  return new Date(lagos.year, lagos.month, lagos.day + addDays);
}

/**
 * Validates that the "to" date selection is valid for the given booking type.
 * For NIGHT and FULL_DAY bookings, the start and end dates must be different (not same day).
 */
export function isValidToDateSelection(
  bookingType: BookingType,
  fromDate: Date | undefined,
  toDate: Date | undefined,
): boolean {
  if (
    (bookingType === NIGHT_BOOKING_TYPE ||
      bookingType === FULL_DAY_BOOKING_TYPE) &&
    fromDate &&
    toDate
  ) {
    const startDay = dayjs(fromDate).startOf("day");
    const endDay = dayjs(toDate).startOf("day");

    if (startDay.isSame(endDay)) {
      return false;
    }
  }

  return true;
}

function requiresOvernightSpan(bookingType: BookingType): boolean {
  return (
    bookingType === NIGHT_BOOKING_TYPE || bookingType === FULL_DAY_BOOKING_TYPE
  );
}

/**
 * Calculates the minimum selectable date for the "To" date picker.
 * For NIGHT and FULL_DAY bookings, prevents same-day selection by requiring at least 1 day after "from".
 * When From is empty, uses the earliest valid To for a derived From.
 */
export function getToDateMinDate(
  bookingType: BookingType,
  fromDate: Date | undefined,
  now: Date = new Date(),
): Date {
  if (!fromDate) {
    const fromMin = dayjs(getFromDateMinDate(bookingType, now)).startOf("day");
    if (requiresOvernightSpan(bookingType)) {
      return fromMin.add(1, "day").toDate();
    }
    return fromMin.toDate();
  }

  if (requiresOvernightSpan(bookingType)) {
    return dayjs(fromDate).startOf("day").add(1, "day").toDate();
  }

  return fromDate;
}

/** Compact label for the redesigned search date trigger. */
export function formatSearchDateRangeLabel(
  fromDate: Date | undefined,
  toDate: Date | undefined,
): string | null {
  if (!fromDate) {
    return null;
  }

  const from = dayjs(fromDate).format("MMM D");
  if (!toDate) {
    return from;
  }
  if (dayjs(fromDate).isSame(toDate, "day")) {
    return from;
  }

  const to = dayjs(toDate).format("MMM D");
  return dayjs(fromDate).format("MMM") === dayjs(toDate).format("MMM")
    ? `${from} - ${dayjs(toDate).format("D")}`
    : `${from} - ${to}`;
}

/** Applies booking-type rules when the search UI updates From/To together. */
export function resolveSearchDateRangeChange(
  bookingType: BookingType,
  from: Date | undefined,
  to: Date | undefined,
): { from: Date | undefined; to: Date | undefined } {
  return {
    from,
    to: bookingType === AIRPORT_PICKUP_BOOKING_TYPE ? from : to,
  };
}

/** Minimum span (days) for range mode in the search calendar picker. */
export function getSearchCalendarMinRangeDays(
  bookingType: BookingType,
  single = false,
): number {
  if (single) {
    return 0;
  }

  if (requiresOvernightSpan(bookingType)) {
    return 1;
  }

  return 0;
}

/** Identifies the first date tapped when replacing an existing completed range. */
export function getFreshRangeStart(
  currentFrom: Date,
  currentTo: Date,
  nextFrom: Date | undefined,
  nextTo: Date | undefined,
): Date {
  if (nextFrom && !dayjs(nextFrom).isSame(currentFrom, "day")) {
    return nextFrom;
  }
  if (nextTo && !dayjs(nextTo).isSame(currentTo, "day")) {
    return nextTo;
  }
  return currentFrom;
}

/**
 * Resolves From/To when the user picks a To date.
 * - DAY: To-first sets From = To
 * - NIGHT / FULL_DAY: To-first sets From = To − 1 day (clamped to min From)
 * Returns null when an existing From makes the To selection invalid.
 */
export function resolveDateRangeOnToChange(
  bookingType: BookingType,
  fromDate: Date | undefined,
  toDate: Date | undefined,
  now: Date = new Date(),
): { from?: Date; to?: Date } | null {
  if (!toDate) {
    return { from: fromDate, to: undefined };
  }

  if (fromDate && !isValidToDateSelection(bookingType, fromDate, toDate)) {
    return null;
  }

  if (fromDate) {
    return { from: fromDate, to: toDate };
  }

  const to = dayjs(toDate).startOf("day");
  const fromMin = dayjs(getFromDateMinDate(bookingType, now)).startOf("day");

  if (requiresOvernightSpan(bookingType)) {
    let from = to.subtract(1, "day");
    if (from.isBefore(fromMin)) {
      from = fromMin;
    }
    const nextTo = to.isAfter(from) ? to : from.add(1, "day");
    return { from: from.toDate(), to: nextTo.toDate() };
  }

  const from = to.isBefore(fromMin) ? fromMin : to;
  return { from: from.toDate(), to: from.toDate() };
}

/**
 * When pickup time is chosen with no dates, fill a valid default range.
 * - DAY: From = To = earliest From
 * - NIGHT / FULL_DAY: From = earliest From, To = From + 1 day
 * Returns null when dates already exist or booking type has no pickup time.
 */
export function ensureDateRangeForPickupTime(
  bookingType: BookingType,
  fromDate: Date | undefined,
  toDate: Date | undefined,
  now: Date = new Date(),
): { from: Date; to: Date } | null {
  if (bookingType === AIRPORT_PICKUP_BOOKING_TYPE) {
    return null;
  }
  if (fromDate || toDate) {
    return null;
  }

  const from = getFromDateMinDate(bookingType, now);
  if (requiresOvernightSpan(bookingType)) {
    return { from, to: dayjs(from).startOf("day").add(1, "day").toDate() };
  }
  return { from, to: from };
}

/**
 * Calculates the number of booking units (days/nights) for a given date range and booking type.
 *
 * @param from - Start date (Date or undefined)
 * @param to - End date (Date or undefined)
 * @param bookingType - Type of booking (DAY, NIGHT, FULL_DAY, or AIRPORT_PICKUP)
 * @returns Number of booking units (minimum 1)
 */
export function calculateBookingUnits(
  from: Date | undefined,
  to: Date | undefined,
  bookingType?: BookingType,
): number {
  if (!from || !to) {
    return 1;
  }

  const fromDate = dayjs(from).startOf("day");
  const toDate = dayjs(to).startOf("day");

  // Validate that from is not after to
  if (fromDate.isAfter(toDate)) {
    return 1;
  }

  const differenceInDays = toDate.diff(fromDate, "day");

  // For NIGHT bookings: number of nights = difference in calendar days
  // Oct 26 to Oct 27 = 1 night
  if (bookingType === NIGHT_BOOKING_TYPE) {
    return Math.max(1, differenceInDays);
  }

  // For FULL_DAY bookings: number of 24-hour periods = difference in calendar days
  // Oct 26 to Oct 27 = 1 full day
  if (bookingType === FULL_DAY_BOOKING_TYPE) {
    return Math.max(1, differenceInDays);
  }

  // For DAY bookings: include both start and end dates
  // Oct 26 to Oct 26 = 1 day
  // Oct 26 to Oct 27 = 2 days
  if (bookingType === DAY_BOOKING_TYPE) {
    return Math.max(1, differenceInDays + 1);
  }

  // For AIRPORT_PICKUP bookings: always 1 unit (one-way trip)
  if (bookingType === AIRPORT_PICKUP_BOOKING_TYPE) {
    return 1;
  }

  // Default fallback (assume DAY booking)
  return 1;
}

type BookingWindowInput = {
  bookingType: BookingType;
  startDate: Date;
  endDate: Date;
  pickupTime?: string;
};

/**
 * Mirrors worker `normalizeBookingTimeWindow` so submitted booking payloads align
 * with server-side leg generation and validation windows.
 */
export function normalizeBookingTimeWindow(input: BookingWindowInput): {
  startDate: Date;
  endDate: Date;
} {
  if (input.bookingType === AIRPORT_PICKUP_BOOKING_TYPE) {
    return {
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
    };
  }

  const startYear = input.startDate.getFullYear();
  const startMonth = input.startDate.getMonth();
  const startDay = input.startDate.getDate();
  const endYear = input.endDate.getFullYear();
  const endMonth = input.endDate.getMonth();
  const endDay = input.endDate.getDate();

  if (input.bookingType === NIGHT_BOOKING_TYPE) {
    const startDate = lagosDateAt(startYear, startMonth, startDay, 23, 0);
    let endDate = lagosDateAt(endYear, endMonth, endDay, 5, 0);
    if (endDate.getTime() <= startDate.getTime()) {
      endDate = new Date(endDate.getTime() + MS_PER_DAY);
    }
    return { startDate, endDate };
  }

  const defaultTime = parsePickupTime(getDefaultPickupTime(input.bookingType));
  const parsed =
    (input.pickupTime ? parsePickupTime(input.pickupTime) : null) ??
    defaultTime ?? { hours: 9, minutes: 0 };

  if (input.bookingType === FULL_DAY_BOOKING_TYPE) {
    const startDate = lagosDateAt(
      startYear,
      startMonth,
      startDay,
      parsed.hours,
      parsed.minutes,
    );
    const daySpan = Math.max(
      1,
      calendarDayDiff(input.startDate, input.endDate),
    );
    return {
      startDate,
      endDate: new Date(startDate.getTime() + 24 * daySpan * MS_PER_HOUR),
    };
  }

  const startDate = lagosDateAt(
    startYear,
    startMonth,
    startDay,
    parsed.hours,
    parsed.minutes,
  );
  const endDate = lagosDateAt(
    endYear,
    endMonth,
    endDay,
    parsed.hours + 12,
    parsed.minutes,
  );
  return { startDate, endDate };
}

function getDefaultPickupTime(bookingType: BookingType): string {
  switch (bookingType) {
    case DAY_BOOKING_TYPE:
      return "7:00 AM";
    case FULL_DAY_BOOKING_TYPE:
      return "6:00 AM";
    default:
      return "9:00 AM";
  }
}

function parsePickupTime(
  pickupTime: string,
): { hours: number; minutes: number } | null {
  const trimmed = pickupTime.trim();
  const time24Match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (time24Match) {
    const hours = Number.parseInt(time24Match[1], 10);
    const minutes = Number.parseInt(time24Match[2], 10);
    if (hours > 23 || minutes > 59) {
      return null;
    }
    return { hours, minutes };
  }

  const time12Match = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(trimmed);
  if (!time12Match) {
    return null;
  }

  let hours = Number.parseInt(time12Match[1], 10);
  const minutes = time12Match[2] ? Number.parseInt(time12Match[2], 10) : 0;
  if (hours < 1 || hours > 12 || minutes > 59) {
    return null;
  }

  const period = time12Match[3].toUpperCase();
  if (period === "PM" && hours !== 12) {
    hours += 12;
  }
  if (period === "AM" && hours === 12) {
    hours = 0;
  }

  return { hours, minutes };
}

/**
 * Fuel policy copy — aligned with hireApp `getFuelTankNote` for booking card parity.
 */
export function getFuelTankNote(
  totalDays: number,
  requiresFullTank = false,
  bookingType?: BookingType,
  pricingIncludesFuel?: boolean,
): string | null {
  if (totalDays <= 0) {
    return null;
  }

  if (pricingIncludesFuel) {
    return null;
  }

  let note: string | null = null;

  if (bookingType === FULL_DAY_BOOKING_TYPE) {
    note = "24-hour booking comes with a full tank";
  } else if (bookingType === NIGHT_BOOKING_TYPE) {
    note = "Night booking comes with 1/3rd of a tank";
  } else if (bookingType === AIRPORT_PICKUP_BOOKING_TYPE) {
    note = "Airport pickup comes with a full tank";
  } else if (requiresFullTank && totalDays <= 2) {
    note = "Booking comes with a full tank";
  } else if (totalDays === 1) {
    note = "Booking comes with 1/3rd of a tank";
  } else if (totalDays === 2) {
    note = "Booking comes with 2/3rd of a tank";
  } else if (totalDays >= 3) {
    note = "Booking comes with a full tank";
  }

  return note
    ? `${note}, after which, it's your responsibility to fill the tank.`
    : null;
}
