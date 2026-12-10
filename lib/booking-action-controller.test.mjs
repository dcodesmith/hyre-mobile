import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

let currentState;
let updateBookingImpl = async () => undefined;
let cancelBookingImpl = async () => undefined;

mock.module("react", {
	namedExports: {
		useState: (initialValue) => {
			if (currentState === undefined) {
				currentState =
					typeof initialValue === "function" ? initialValue() : initialValue;
			}
			const setState = (updater) => {
				currentState =
					typeof updater === "function" ? updater(currentState) : updater;
			};
			return [currentState, setState];
		},
	},
});

mock.module("@/hooks/use-booking-actions", {
	namedExports: {
		useBookingActions: () => ({
			updateBooking: (...args) => updateBookingImpl(...args),
			cancelBooking: (...args) => cancelBookingImpl(...args),
			isUpdatingBooking: false,
			isCancellingBooking: false,
		}),
	},
});

mock.module("@/hooks/use-booking-action-eligibility", {
	namedExports: {
		useBookingActionEligibility: () => ({
			canEdit: true,
			canCancel: true,
		}),
	},
});

mock.module("@/services/bookings", {
	namedExports: {
		getBookingActionErrorMessage: (error, fallback) =>
			error instanceof Error && error.message ? error.message : fallback,
	},
});

const { useBookingActionController } = await import(
	"../hooks/use-booking-action-controller.ts"
);

const BOOKING = {
	id: "booking-1",
	type: "DAY",
	startDate: "2026-10-05T08:00:00.000Z",
	pickupLocation: "Victoria Island, Lagos",
	returnLocation: "Victoria Island, Lagos",
	canEdit: true,
	canCancel: true,
	modificationCutoffAt: "2026-10-05T06:00:00.000Z",
	paymentStatus: "PAID",
};

test("clearing Modify dialog closes with no stale error feedback", async () => {
	currentState = undefined;
	updateBookingImpl = async () => {
		throw new Error("Modification window has passed.");
	};

	let controller = useBookingActionController(BOOKING, false);
	controller.openModifyDialog();
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isModifyDialogOpen, true);

	await controller.submitBookingUpdate();
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isModifyDialogOpen, true);
	assert.deepEqual(controller.feedback, {
		type: "error",
		message: "Modification window has passed.",
	});

	controller.setModifyDialogOpen(false);
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isModifyDialogOpen, false);
	assert.equal(controller.feedback, null);
});

test("clearing Cancel dialog closes with no stale error feedback", async () => {
	currentState = undefined;
	cancelBookingImpl = async () => {
		throw new Error("Cannot cancel an active trip.");
	};

	let controller = useBookingActionController(BOOKING, false);
	controller.openCancelDialog();
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isCancelDialogOpen, true);

	await controller.submitBookingCancellation();
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isCancelDialogOpen, true);
	assert.deepEqual(controller.feedback, {
		type: "error",
		message: "Cannot cancel an active trip.",
	});

	controller.setCancelDialogOpen(false);
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isCancelDialogOpen, false);
	assert.equal(controller.feedback, null);
});

test("closing a dialog preserves success feedback but reopening clears it", async () => {
	currentState = undefined;
	updateBookingImpl = async () => undefined;

	let controller = useBookingActionController(BOOKING, false);
	controller.openModifyDialog();
	controller = useBookingActionController(BOOKING, false);

	await controller.submitBookingUpdate();
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.isModifyDialogOpen, false);
	assert.equal(controller.feedback?.type, "success");

	controller.setModifyDialogOpen(false);
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.feedback?.type, "success");

	controller.setModifyDialogOpen(true);
	controller = useBookingActionController(BOOKING, false);
	assert.equal(controller.feedback, null);
});

test("booking action dialogs render error feedback inside both Modify and Cancel dialogs", () => {
	const dialogsSource = readFileSync(
		new URL("../components/booking-action-dialogs.tsx", import.meta.url),
		"utf8",
	);
	const dialogContents = dialogsSource.match(
		/<DialogContent>[\s\S]*?<\/DialogContent>/g,
	);

	assert.equal(dialogContents?.length, 2);
	assert.match(
		dialogsSource,
		/import \{ BookingActionFeedbackBanner \} from "@\/components\/booking-action-feedback-banner"/,
	);
	for (const content of dialogContents) {
		assert.match(content, /<BookingActionFeedbackBanner/);
	}
	assert.match(dialogsSource, /feedback\?\.type === "error"/);
});

test("home category pills navigate to search instead of rendering no-op pressables", () => {
	const heroSource = readFileSync(
		new URL("../components/home/booking-hero.tsx", import.meta.url),
		"utf8",
	);
	const pillsSection = heroSource.match(
		/\{data\.categories\.map\(\(category\) =>[\s\S]*?<\/ScrollView>/,
	)?.[0];

	assert.ok(pillsSection);
	assert.match(
		heroSource,
		/import \{ buildCategorySearchQuery \} from "@\/lib\/category-search-query"/,
	);
	assert.match(heroSource, /import \{ useRouter \} from "expo-router"/);
	assert.match(pillsSection, /buildCategorySearchQuery\(category\)/);
	assert.match(pillsSection, /onPress=\{[\s\S]*?router\.push\(/);
	assert.match(pillsSection, /accessibilityRole="button"/);
});
