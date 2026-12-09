import assert from "node:assert/strict";
import test from "node:test";
import { filterAirlines, shouldShowAirlineSuggestions } from "./airline-data.ts";
import {
  AIRPORT_PICKUP_BUFFER_MINUTES,
  AIRPORT_PICKUP_DRIVE_TIME_MULTIPLIER,
  deriveAirportPickupWindow,
  formatLagosDateOnly,
  getFlightArrivalTime,
  isCompleteFlightNumber,
  isUnbookableFlightErrorCode,
  normalizeFlightNumber,
} from "./airport-pickup.ts";
import { formatBookingDate, formatBookingTime } from "./booking-detail-display.ts";

test("normalizeFlightNumber strips spaces and uppercases", () => {
  assert.equal(normalizeFlightNumber(" ba 123 "), "BA123");
  assert.equal(normalizeFlightNumber(null), "");
});

test("deriveAirportPickupWindow applies worker buffer and drive multiplier", () => {
  const arrivalTime = new Date("2026-07-31T10:00:00.000Z");
  const driveTimeMinutes = 50;
  const window = deriveAirportPickupWindow(arrivalTime, driveTimeMinutes);

  assert.equal(AIRPORT_PICKUP_BUFFER_MINUTES, 40);

  const expectedStart = new Date(
    arrivalTime.getTime() + 40 * 60 * 1000,
  );
  const expectedDrive = Math.ceil(
    driveTimeMinutes * AIRPORT_PICKUP_DRIVE_TIME_MULTIPLIER,
  );
  const expectedEnd = new Date(
    expectedStart.getTime() + expectedDrive * 60 * 1000,
  );

  assert.equal(window.startDate.toISOString(), expectedStart.toISOString());
  assert.equal(window.endDate.toISOString(), expectedEnd.toISOString());
  assert.equal(expectedDrive, 60);
});

test("isUnbookableFlightErrorCode covers worker rejection codes", () => {
  assert.equal(isUnbookableFlightErrorCode("FLIGHT_ALREADY_LANDED"), true);
  assert.equal(isUnbookableFlightErrorCode("NETWORK_ERROR"), false);
  assert.equal(isUnbookableFlightErrorCode(undefined), false);
});

test("isCompleteFlightNumber rejects bare airline codes and all-numeric strings", () => {
  for (const invalid of ["", "BA", "BAW", "P4", "W3", "9J", "Q9", "12345"]) {
    assert.equal(isCompleteFlightNumber(invalid), false, `expected ${invalid} invalid`);
  }
  for (const valid of ["BA74", "BA 74", "BAW74", "P47579", "W3 101", "9J351", "Q9401"]) {
    assert.equal(isCompleteFlightNumber(valid), true, `expected ${valid} valid`);
  }
});

test("formatLagosDateOnly formats calendar dates in Africa/Lagos", () => {
  assert.equal(
    formatLagosDateOnly(new Date("2026-07-31T23:30:00.000Z")),
    "2026-08-01",
  );
});

test("getFlightArrivalTime prefers server-provided arrivalTime", () => {
  const arrival = getFlightArrivalTime({
    flightNumber: "BA75",
    flightId: "BAW75-1",
    origin: "EGLL",
    destination: "DNMM",
    scheduledArrival: "2026-07-31T10:00:00.000Z",
    estimatedArrival: "2026-07-31T10:20:00.000Z",
    arrivalTime: "2026-07-31T10:45:00.000Z",
    arrivalTimeSource: "estimated",
  });
  assert.equal(arrival.toISOString(), "2026-07-31T10:45:00.000Z");
});

test("booking detail display formatters return TBD for invalid dates", () => {
  assert.equal(formatBookingDate("invalid-date"), "TBD");
  assert.equal(formatBookingTime("invalid-date"), "TBD");
});

test("airline suggestions support airline names and updated Nigerian carriers", () => {
  assert.equal(shouldShowAirlineSuggestions("Ibom"), true);
  assert.equal(shouldShowAirlineSuggestions("Air Peace"), true);

  assert.equal(filterAirlines("QI", { nigeriaOnly: true })[0]?.name, "Ibom Air");
  assert.equal(filterAirlines("Ibom", { nigeriaOnly: true })[0]?.iata, "QI");
  assert.equal(filterAirlines("VK", { nigeriaOnly: true })[0]?.name, "ValueJet");
  assert.equal(filterAirlines("Q9", { nigeriaOnly: true })[0]?.name, "Green Africa");
  assert.equal(filterAirlines("OF", { nigeriaOnly: true })[0]?.name, "Overland Airways");
  assert.equal(filterAirlines("9J", { nigeriaOnly: true })[0]?.name, "Dana Air");
  assert.equal(filterAirlines("HG", { nigeriaOnly: true }).length, 0);
  assert.equal(
    filterAirlines("RW", { nigeriaOnly: true }).some((a) => a.iata === "RW"),
    false,
  );
});
