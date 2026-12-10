import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readRepositoryFile = (path) =>
	readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("keeps preview and production API origins isolated", () => {
	const eas = JSON.parse(readRepositoryFile("eas.json"));

	assert.equal(eas.build.development.environment, "development");
	assert.equal(eas.build.preview.environment, "preview");
	assert.equal(
		eas.build.preview.env.EXPO_PUBLIC_API_BASE_URL,
		"https://hyre-worker-nestjs.fly.dev",
	);
	assert.equal(eas.build.production.environment, "production");
	assert.equal(
		eas.build.production.env.EXPO_PUBLIC_API_BASE_URL,
		"https://api.tripdly.com",
	);
	assert.equal(
		eas.build.production.env.EXPO_PUBLIC_TRUSTED_ORIGIN,
		"https://api.tripdly.com",
	);
});

test("keeps production builds manual, verified, and approval-gated", () => {
	const workflow = readRepositoryFile(".eas/workflows/production.yml");

	assert.match(workflow, /workflow_dispatch: \{\}/);
	assert.doesNotMatch(workflow, /push:/);
	assert.match(workflow, /type: require-approval/);
	assert.match(workflow, /uses: eas\/checkout/);
	assert.match(workflow, /git fetch --no-tags --depth=1 origin main/);
	assert.match(workflow, /git rev-parse HEAD.*git rev-parse FETCH_HEAD/);
	assert.doesNotMatch(workflow, /github\.ref_name/);
	assert.match(
		workflow,
		/Production builds must run from the current main commit\./,
	);
	assert.match(workflow, /root\.environment !== "production"/);
	assert.equal(workflow.match(/needs: \[approve\]/g)?.length, 2);
});

test("disables iOS tablet support and expo-secure-store Face ID permission", async () => {
	const { default: config } = await import("../app.config.js");

	assert.equal(config.expo.ios.supportsTablet, false);

	const secureStorePlugins = config.expo.plugins.filter(
		(plugin) =>
			plugin === "expo-secure-store" ||
			(Array.isArray(plugin) && plugin[0] === "expo-secure-store"),
	);

	assert.equal(secureStorePlugins.length, 1);
	assert.deepEqual(secureStorePlugins[0], [
		"expo-secure-store",
		{ faceIDPermission: false },
	]);
});
