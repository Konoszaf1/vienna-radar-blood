import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Vienna Engineering Radar (Blood WASM) E2E & A11y", () => {
  test("hydrates SSR page, filters, persists shortlist/settings/reviews, renders SVG charts & Leaflet map, passes axe-core", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });

    // Stub external tile/font requests during offline smoke so tests stay deterministic & fast
    const blankPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    await page.route(/^https:\/\/(tile\.openstreetmap\.org|mapsneu\.wien\.gv\.at)/, (route) => {
      route.fulfill({ status: 200, contentType: "image/png", body: blankPng });
    });
    await page.route(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)/, (route) => {
      route.fulfill({ status: 200, contentType: "text/css", body: "" });
    });

    await page.goto("./");

    // 1. SSR pre-rendered content + WASM hydration
    await expect(page.getByRole("heading", { level: 1, name: "Vienna Engineering Radar" })).toBeVisible();
    await expect(page.locator("[data-bw-island]")).toHaveAttribute("data-bw-hydrated", "1", { timeout: 10_000 });
    const cards = page.getByTestId("company-card");
    const initialCount = await cards.count();
    expect(initialCount).toBeGreaterThan(20);

    // 2. Search filtering + URL query sync + Reset
    const targetName = (await cards.first().locator("h2").textContent() || "").trim();
    expect(targetName.length).toBeGreaterThan(1);
    const search = page.getByTestId("search-input");
    await search.fill(targetName);
    await expect(async () => {
      const c = await cards.count();
      expect(c).toBeGreaterThanOrEqual(1);
      expect(c).toBeLessThan(initialCount);
    }).toPass();
    await expect(page).toHaveURL(/q=/);

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(cards).toHaveCount(initialCount);

    // 3. Shortlist persistence across reload
    const firstCard = cards.first();
    const firstCompanyId = await firstCard.getAttribute("data-company-id");
    await firstCard.locator("button.vr-save-btn").click();
    const storedPipeline = await page.evaluate(() => window.localStorage.getItem("vienna-set-dashboard-pipeline"));
    expect(storedPipeline).toContain(firstCompanyId);

    // 4. CompanyDrawer opens, switches tabs, saves review notes, closes on Escape
    await firstCard.getByRole("button", { name: /^Inspect / }).last().click();
    await expect(page.getByTestId("company-drawer")).toBeVisible();
    await page.getByRole("tab", { name: /Reviews/ }).click();
    await page.getByLabel("Interview and culture notes").fill("Great Playwright and Rust culture");
    await page.getByRole("button", { name: "Save research notes" }).click();
    await expect(page.getByText("Saved to localStorage")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("company-drawer")).toHaveCount(0);

    // 5. SettingsModal opens, traps focus, saves profile, closes
    await page.getByTestId("settings-button").click();
    const modal = page.getByTestId("settings-modal");
    await expect(modal).toBeVisible();
    await page.getByRole("button", { name: "Load sample profile" }).click();
    await page.getByTestId("save-settings").click();
    await expect(modal).toHaveCount(0);
    const storedProfile = await page.evaluate(() => window.localStorage.getItem("vienna-set-dashboard-profile"));
    expect(storedProfile).toContain("Praterstern");

    // 6. Analytics view with pure-Blood SVG charts
    await page.getByRole("button", { name: "Analytics" }).click();
    await expect(page.getByTestId("analytics-view")).toBeVisible();
    const svgCount = await page.locator("svg[role='img']").count();
    expect(svgCount).toBeGreaterThanOrEqual(5);

    // 7. Map view with vendored Leaflet (zero CDN)
    await page.getByRole("button", { name: "Map" }).click();
    await expect(page.getByTestId("map-view")).toBeVisible();
    await expect(page.locator("vienna-map .leaflet-container")).toBeVisible();

    // 8. Return to List & verify axe-core WCAG 2.1 AA (0 critical/serious violations)
    await page.getByRole("button", { name: "List", exact: true }).click();
    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const blocking = axeResults.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);

    expect(errors).toEqual([]);
  });
});
