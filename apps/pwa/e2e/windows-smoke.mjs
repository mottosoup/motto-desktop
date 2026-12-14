import { chromium } from "playwright";

const browser = await chromium.connectOverCDP(process.env.CDP_URL ?? "http://127.0.0.1:9222");
const pages = browser.contexts().flatMap((context) => context.pages());
const page = pages.find((candidate) => /tauri|localhost|127\.0\.0\.1/.test(candidate.url())) ?? pages[0];
if (!page) throw new Error("Motto WebView page not found");

await page.waitForLoadState("domcontentloaded");
await page.waitForFunction(() => document.body.innerText.includes("motto"), null, { timeout: 120000 });

await page.getByRole("button", { name: "Wallet", exact: true }).click();
await page.getByRole("heading", { name: "Create your wallet." }).waitFor({ timeout: 60000 });
const passphrase = "MottoSmokePass123!";
const fields = page.locator('input[type="password"]');
await fields.nth(0).fill(passphrase);
await fields.nth(1).fill(passphrase);
await page.getByRole("button", { name: "Create wallet", exact: true }).click();
await page.getByText("Without a backup, Motto cannot recover your wallet.", { exact: false }).waitFor({ timeout: 120000 });
await page.getByRole("button", { name: "Cancel", exact: true }).click();
await page.getByText("Lock wallet", { exact: true }).waitFor({ timeout: 30000 });
await page.getByRole("button", { name: "Lock wallet", exact: true }).click();
await page.getByRole("heading", { name: "Unlock your wallet." }).waitFor({ timeout: 30000 });
await page.locator('input[type="password"]').first().fill(passphrase);
await page.getByRole("button", { name: "Unlock", exact: true }).click();
await page.getByText("Lock wallet", { exact: true }).waitFor({ timeout: 120000 });

await page.getByRole("button", { name: "Reader", exact: true }).click();
await page.getByText("Read the chapter.", { exact: false }).first().waitFor({ timeout: 30000 });
await page.getByRole("button", { name: "Settings", exact: true }).click();
await page.getByText("Tor exit confirmed", { exact: false }).waitFor({ timeout: 120000 });
await page.screenshot({ path: "windows-smoke.png", fullPage: true });

const body = await page.locator("body").innerText();
if (!body.includes("Tor exit confirmed")) throw new Error("Tor status missing from Settings");
console.log("Windows UI smoke passed");

await browser.close();
