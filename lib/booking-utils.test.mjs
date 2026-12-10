import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as bookingUtils from "./booking-utils.ts";

const {
  calculateBookingUnits,
  formatSearchDateRangeLabel,
  getFreshRangeStart,
  getFromDateMinDate,
  getSearchCalendarMinRangeDays,
  isValidToDateSelection,
  normalizeBookingTimeWindow,
  resolveSearchDateRangeChange,
} = bookingUtils;

const TEST_TIMEZONES = [
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Tokyo",
  "Africa/Lagos",
];

function withTimezone(tz, fn) {
  const previous = process.env.TZ;
  process.env.TZ = tz;
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previous;
    }
  }
}

const atLocal = (year, monthIndex, day, hour = 0, minute = 0) =>
  new Date(year, monthIndex, day, hour, minute, 0, 0);

test("DAY and FULL_DAY roll From to tomorrow based on Africa/Lagos cutoffs in any device timezone", () => {
  // 2026-07-31 10:59 WAT (11 AM still bookable) vs 11:00 WAT (11 AM passed -> rolls to Aug 1)
  const dayBeforeCutoff = new Date("2026-07-31T09:59:00.000Z");
  const dayAtCutoff = new Date("2026-07-31T10:00:00.000Z");
  // 2026-07-31 22:59 WAT (11 PM still bookable) vs 23:00 WAT (11 PM passed -> rolls to Aug 1)
  const fullDayBeforeCutoff = new Date("2026-07-31T21:59:00.000Z");
  const fullDayAtCutoff = new Date("2026-07-31T22:00:00.000Z");
  // 2026-07-31 00:30 WAT — still Jul 30 16:30 PDT in Los Angeles
  const afterLagosMidnight = new Date("2026-07-30T23:30:00.000Z");

  for (const tz of TEST_TIMEZONES) {
    withTimezone(tz, () => {
      const dayMinBefore = getFromDateMinDate("DAY", dayBeforeCutoff);
      assert.equal(dayMinBefore.getFullYear(), 2026, tz);
      assert.equal(dayMinBefore.getMonth(), 6, tz);
      assert.equal(dayMinBefore.getDate(), 31, tz);
      assert.equal(bookingUtils.hasTimePassed(dayMinBefore, 11, dayBeforeCutoff), false, `${tz} 10:59 WAT keeps 11 AM`);

      const dayMinAtCutoff = getFromDateMinDate("DAY", dayAtCutoff);
      assert.equal(dayMinAtCutoff.getFullYear(), 2026, tz);
      assert.equal(dayMinAtCutoff.getMonth(), 7, tz);
      assert.equal(dayMinAtCutoff.getDate(), 1, tz);
      assert.equal(bookingUtils.hasTimePassed(dayMinAtCutoff, 7, dayAtCutoff), false, `${tz} 11:00 WAT rolls to tomorrow`);

      const fullDayMinBefore = getFromDateMinDate("FULL_DAY", fullDayBeforeCutoff);
      assert.equal(fullDayMinBefore.getMonth(), 6, tz);
      assert.equal(fullDayMinBefore.getDate(), 31, tz);
      assert.equal(bookingUtils.hasTimePassed(fullDayMinBefore, 23, fullDayBeforeCutoff), false, `${tz} 22:59 WAT keeps 11 PM`);

      const fullDayMinAtCutoff = getFromDateMinDate("FULL_DAY", fullDayAtCutoff);
      assert.equal(fullDayMinAtCutoff.getMonth(), 7, tz);
      assert.equal(fullDayMinAtCutoff.getDate(), 1, tz);
      assert.equal(bookingUtils.hasTimePassed(fullDayMinAtCutoff, 6, fullDayAtCutoff), false, `${tz} 23:00 WAT rolls to tomorrow`);

      const lagosToday = getFromDateMinDate("DAY", afterLagosMidnight);
      assert.equal(lagosToday.getMonth(), 6, tz);
      assert.equal(lagosToday.getDate(), 31, tz);
    });
  }
});

test("NIGHT and FULL_DAY reject same-day To selection", () => {
  const from = atLocal(2026, 6, 31);
  const sameDay = atLocal(2026, 6, 31);
  const nextDay = atLocal(2026, 7, 1);

  assert.equal(isValidToDateSelection("NIGHT", from, sameDay), false);
  assert.equal(isValidToDateSelection("FULL_DAY", from, sameDay), false);
  assert.equal(isValidToDateSelection("NIGHT", from, nextDay), true);
  assert.equal(isValidToDateSelection("DAY", from, sameDay), true);
});

test("calculateBookingUnits mirrors worker day/night/full-day rules", () => {
  const from = atLocal(2026, 9, 26);
  const sameDay = atLocal(2026, 9, 26);
  const nextDay = atLocal(2026, 9, 27);

  assert.equal(calculateBookingUnits(from, sameDay, "DAY"), 1);
  assert.equal(calculateBookingUnits(from, nextDay, "DAY"), 2);
  assert.equal(calculateBookingUnits(from, nextDay, "NIGHT"), 1);
  assert.equal(calculateBookingUnits(from, nextDay, "FULL_DAY"), 1);
  assert.equal(calculateBookingUnits(from, nextDay, "AIRPORT_PICKUP"), 1);
});

test("formatSearchDateRangeLabel compacts same-month ranges", () => {
  const from = atLocal(2026, 2, 5);
  const toSameMonth = atLocal(2026, 2, 12);
  const toOtherMonth = atLocal(2026, 3, 2);

  assert.equal(formatSearchDateRangeLabel(undefined, toSameMonth), null);
  assert.equal(formatSearchDateRangeLabel(from, undefined), "Mar 5");
  assert.equal(formatSearchDateRangeLabel(from, from), "Mar 5");
  assert.equal(formatSearchDateRangeLabel(from, toSameMonth), "Mar 5 - 12");
  assert.equal(formatSearchDateRangeLabel(from, toOtherMonth), "Mar 5 - Apr 2");
});

test("resolveSearchDateRangeChange mirrors airport single-date search", () => {
  const from = atLocal(2026, 2, 5);
  const to = atLocal(2026, 2, 8);

  assert.deepEqual(resolveSearchDateRangeChange("DAY", from, to), {
    from,
    to,
  });
  assert.deepEqual(resolveSearchDateRangeChange("AIRPORT_PICKUP", from, to), {
    from,
    to: from,
  });
});

test("getSearchCalendarMinRangeDays enforces overnight spans in range mode", () => {
  assert.equal(getSearchCalendarMinRangeDays("DAY"), 0);
  assert.equal(getSearchCalendarMinRangeDays("NIGHT"), 1);
  assert.equal(getSearchCalendarMinRangeDays("FULL_DAY"), 1);
  assert.equal(getSearchCalendarMinRangeDays("AIRPORT_PICKUP", true), 0);
  assert.equal(getSearchCalendarMinRangeDays("NIGHT", true), 0);
});

test("getFreshRangeStart replaces an existing completed range", () => {
  const currentFrom = atLocal(2026, 9, 11);
  const currentTo = atLocal(2026, 9, 14);
  const earlierDate = atLocal(2026, 9, 10);
  const laterDate = atLocal(2026, 9, 18);

  assert.equal(
    getFreshRangeStart(currentFrom, currentTo, currentFrom, laterDate),
    laterDate,
  );
  assert.equal(
    getFreshRangeStart(currentFrom, currentTo, earlierDate, currentTo),
    earlierDate,
  );
  assert.equal(
    getFreshRangeStart(currentFrom, currentTo, undefined, undefined),
    currentFrom,
  );
});

test("normalizeBookingTimeWindow produces Africa/Lagos (UTC+1) timestamps regardless of device timezone", () => {
  for (const tz of TEST_TIMEZONES) {
    withTimezone(tz, () => {
      // 1-day DAY booking at 7:00 AM WAT (default): must never spill past Lagos midnight in US/LA
      const defaultDayWindow = normalizeBookingTimeWindow({
        bookingType: "DAY",
        startDate: atLocal(2026, 6, 31),
        endDate: atLocal(2026, 6, 31),
      });
      assert.equal(
        defaultDayWindow.startDate.toISOString(),
        "2026-07-31T06:00:00.000Z",
        `${tz} DAY 7 AM start`,
      );
      assert.equal(
        defaultDayWindow.endDate.toISOString(),
        "2026-07-31T18:00:00.000Z",
        `${tz} DAY 7 AM end`,
      );

      // Multi-day DAY booking at 9:00 AM WAT
      const multiDayWindow = normalizeBookingTimeWindow({
        bookingType: "DAY",
        startDate: atLocal(2026, 6, 31),
        endDate: atLocal(2026, 7, 2),
        pickupTime: "9:00 AM",
      });
      assert.equal(
        multiDayWindow.startDate.toISOString(),
        "2026-07-31T08:00:00.000Z",
        `${tz} multi-day DAY start`,
      );
      assert.equal(
        multiDayWindow.endDate.toISOString(),
        "2026-08-02T20:00:00.000Z",
        `${tz} multi-day DAY end`,
      );

      // NIGHT booking in winter (London GMT = UTC+0): must not shift +1 day in Lagos
      const winterNightWindow = normalizeBookingTimeWindow({
        bookingType: "NIGHT",
        startDate: atLocal(2026, 0, 15),
        endDate: atLocal(2026, 0, 16),
      });
      assert.equal(
        winterNightWindow.startDate.toISOString(),
        "2026-01-15T22:00:00.000Z",
        `${tz} winter NIGHT start`,
      );
      assert.equal(
        winterNightWindow.endDate.toISOString(),
        "2026-01-16T04:00:00.000Z",
        `${tz} winter NIGHT end`,
      );

      // NIGHT booking with same-day fallback rolls end to next morning 5:00 AM WAT
      const sameDayNightWindow = normalizeBookingTimeWindow({
        bookingType: "NIGHT",
        startDate: atLocal(2026, 6, 31),
        endDate: atLocal(2026, 6, 31),
      });
      assert.equal(
        sameDayNightWindow.startDate.toISOString(),
        "2026-07-31T22:00:00.000Z",
        `${tz} same-day NIGHT start`,
      );
      assert.equal(
        sameDayNightWindow.endDate.toISOString(),
        "2026-08-01T04:00:00.000Z",
        `${tz} same-day NIGHT end`,
      );

      // FULL_DAY 1-day (default 6:00 AM WAT)
      const fullDayWindow = normalizeBookingTimeWindow({
        bookingType: "FULL_DAY",
        startDate: atLocal(2026, 6, 31),
        endDate: atLocal(2026, 7, 1),
      });
      assert.equal(
        fullDayWindow.startDate.toISOString(),
        "2026-07-31T05:00:00.000Z",
        `${tz} FULL_DAY 1-day start`,
      );
      assert.equal(
        fullDayWindow.endDate.toISOString(),
        "2026-08-01T05:00:00.000Z",
        `${tz} FULL_DAY 1-day end`,
      );

      // FULL_DAY 2-day spanning US DST spring-forward (Mar 8, 2026) at 10:00 PM WAT
      const fullDayDstWindow = normalizeBookingTimeWindow({
        bookingType: "FULL_DAY",
        startDate: atLocal(2026, 2, 7),
        endDate: atLocal(2026, 2, 9),
        pickupTime: "10:00 PM",
      });
      assert.equal(
        fullDayDstWindow.startDate.toISOString(),
        "2026-03-07T21:00:00.000Z",
        `${tz} FULL_DAY DST start`,
      );
      assert.equal(
        fullDayDstWindow.endDate.toISOString(),
        "2026-03-09T21:00:00.000Z",
        `${tz} FULL_DAY DST end`,
      );

      // AIRPORT_PICKUP preserves exact UTC instants untouched
      const airportStart = new Date("2026-07-31T18:10:00.000Z");
      const airportEnd = new Date("2026-07-31T19:30:00.000Z");
      const airportWindow = normalizeBookingTimeWindow({
        bookingType: "AIRPORT_PICKUP",
        startDate: airportStart,
        endDate: airportEnd,
      });
      assert.equal(
        airportWindow.startDate.toISOString(),
        airportStart.toISOString(),
        `${tz} AIRPORT start`,
      );
      assert.equal(
        airportWindow.endDate.toISOString(),
        airportEnd.toISOString(),
        `${tz} AIRPORT end`,
      );
    });
  }
});

test("hasTimePassed evaluates selected calendar date against Africa/Lagos clock in any device timezone", () => {
  assert.equal(typeof bookingUtils.hasTimePassed, "function");

  // 2026-07-31 09:30 WAT (01:30 PDT in LA, 17:30 JST in Tokyo)
  const lagos930Am = new Date("2026-07-31T08:30:00.000Z");
  // 2026-07-31 00:30 WAT (Jul 30 16:30 PDT in LA)
  const lagos0030Am = new Date("2026-07-30T23:30:00.000Z");

  for (const tz of TEST_TIMEZONES) {
    withTimezone(tz, () => {
      const jul31 = atLocal(2026, 6, 31);
      const aug1 = atLocal(2026, 7, 1);
      const jul30 = atLocal(2026, 6, 30);

      assert.equal(bookingUtils.hasTimePassed(jul31, 7, lagos930Am), true, `${tz} 7 AM`);
      assert.equal(bookingUtils.hasTimePassed(jul31, 9, lagos930Am), true, `${tz} 9 AM`);
      assert.equal(bookingUtils.hasTimePassed(jul31, 10, lagos930Am), false, `${tz} 10 AM`);
      assert.equal(bookingUtils.hasTimePassed(jul31, 11, lagos930Am), false, `${tz} 11 AM`);
      assert.equal(bookingUtils.hasTimePassed(aug1, 7, lagos930Am), false, `${tz} tomorrow`);
      assert.equal(bookingUtils.hasTimePassed(jul30, 11, lagos0030Am), true, `${tz} yesterday in Lagos`);
      assert.equal(bookingUtils.hasTimePassed(jul31, 7, lagos0030Am), false, `${tz} today 00:30 WAT`);
    });
  }
});

test("toLagosCalendarDate maps UTC booking timestamps to their Africa/Lagos calendar day", () => {
  assert.equal(typeof bookingUtils.toLagosCalendarDate, "function");

  // 2026-07-31 07:00 WAT is Jul 30 23:00 PDT in Los Angeles
  const bookingStart = new Date("2026-07-31T06:00:00.000Z");
  for (const tz of TEST_TIMEZONES) {
    withTimezone(tz, () => {
      const calendarDay = bookingUtils.toLagosCalendarDate(bookingStart);
      assert.equal(calendarDay.getFullYear(), 2026, tz);
      assert.equal(calendarDay.getMonth(), 6, tz);
      assert.equal(calendarDay.getDate(), 31, tz);
    });
  }
});

test("Lagos booking helpers avoid Intl.DateTimeFormat.prototype.formatToParts for Hermes safety", () => {
  const originalFormatToParts = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = () => {
    throw new Error("formatToParts should not be called");
  };

  try {
    withTimezone("America/Los_Angeles", () => {
      assert.equal(
        normalizeBookingTimeWindow({
          bookingType: "DAY",
          startDate: atLocal(2026, 6, 31),
          endDate: atLocal(2026, 6, 31),
          pickupTime: "7:00 AM",
        }).startDate.toISOString(),
        "2026-07-31T06:00:00.000Z",
      );
      assert.equal(
        bookingUtils.hasTimePassed(
          atLocal(2026, 6, 31),
          9,
          new Date("2026-07-31T08:30:00.000Z"),
        ),
        true,
      );
    });
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = originalFormatToParts;
  }
});

test("TimePicker and BookingActionDialogs use Lagos booking timezone helpers", () => {
  const timePickerSource = readFileSync(
    new URL("../components/booking-search/TimePicker.tsx", import.meta.url),
    "utf8",
  );
  const dialogsSource = readFileSync(
    new URL("../components/booking-action-dialogs.tsx", import.meta.url),
    "utf8",
  );

  assert.match(timePickerSource, /import\s*\{[^}]*hasTimePassed[^}]*\}\s*from\s*"@\/lib\/booking-utils"/);
  assert.doesNotMatch(timePickerSource, /now\.getHours\(\)/);
  assert.match(dialogsSource, /toLagosCalendarDate\(new Date\(booking\.startDate\)\)/);
});
