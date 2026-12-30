import { expect, test } from "@playwright/test";
import { mockAuthenticatedApp } from "./support/mockSupabase";

/**
 * A lazy page that suspended during its entrance animation used to leave
 * #main-content stuck at opacity 0, so the whole page looked blank.
 * toBeVisible() ignores opacity, so read the computed value. Reduced motion
 * must stay off: it hides the problem.
 */
for (const path of ["/dashboard", "/recovery", "/challenges"]) {
	test(`cold load of ${path} fades in fully`, async ({ page }) => {
		await mockAuthenticatedApp(page, { tier: "FLAME" });
		await page.goto(path);
		await expect(page.locator("#main-content")).toHaveCSS("opacity", "1", {
			timeout: 15_000,
		});
		await expect(
			page.locator("#main-content h1:visible").first(),
		).toBeVisible();
	});
}
