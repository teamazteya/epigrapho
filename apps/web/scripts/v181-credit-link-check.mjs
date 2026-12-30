/*
 * Epigrapho 1.8.1: API.Bible asks for a link beside its text. With NTV picked,
 * the credit of the hover box, of the inline panel and of an inserted block
 * each hold one that opens api.bible in a new tab and leaves the note alone.
 *
 * The verse server is answered here, so the check spends no calls.
 *
 *   npx serve -s build -p 4176
 *   node scripts/v181-credit-link-check.mjs [http://localhost:4176]
 */
import { chromium } from "playwright";

const site = (process.argv[2] || "http://localhost:4176").replace(/\/$/, "");
const REF = '.ProseMirror:visible span[data-scripture-ref="JHN.3.16"]';
const LINK = 'a[href="https://api.bible"]';
const problems = [];
const expect = (ok, what) => {
  console.log(`${ok ? "GREEN" : "RED  "}  ${what}`);
  if (!ok) problems.push(what);
};

const browser = await chromium.launch();

async function openNote(mode) {
  const context = await browser.newContext({
    locale: "es-MX",
    serviceWorkers: "block"
  });
  await context.addInitScript((mode) => {
    localStorage.setItem("welcome:hide", "true");
    localStorage.setItem("translation", JSON.stringify("NTV"));
    localStorage.setItem("scripture-preview-mode", JSON.stringify(mode));
  }, mode);
  await context.route("**/api/verse**", (route) =>
    route.fulfill({
      json: { text: "[16] Texto de prueba." },
      headers: { "Access-Control-Allow-Origin": "*" }
    })
  );
  await context.route("https://api.bible/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "api.bible" })
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => console.error("pageerror:", error.message));
  await page.goto(site);
  await page.locator("#app").waitFor();
  await page.keyboard.press("Escape");
  const editor = page.locator(".ProseMirror:visible").first();
  if (!(await editor.isVisible().catch(() => false)))
    await page.keyboard.press("Control+n");
  await editor.waitFor();
  await editor.click();
  await page.keyboard.type("Lee Juan 3:16 hoy", { delay: 25 });
  await page.locator(REF).first().waitFor();
  // Let the first save swap the document in before anything opens.
  await page.waitForTimeout(3000);
  return { context, page };
}

async function opensApiBible(context, page, where, what) {
  const box = page.locator(where).first();
  await box.getByText("Texto de prueba").first().waitFor();
  const before = page.url();
  const pages = context.pages().length;
  const opened = context.waitForEvent("page", { timeout: 10_000 }).then(
    (tab) => tab.waitForURL(/^https:\/\/api\.bible/).then(() => tab),
    () => undefined
  );
  await box.locator(LINK).first().click();
  const tab = await opened;
  await page.waitForTimeout(500);
  expect(
    !!tab && context.pages().length === pages + 1 && page.url() === before,
    `${what}: el enlace abre api.bible en una sola pestaña nueva`
  );
  await tab?.close();
}

{
  const { context, page } = await openNote("hover");
  await page.locator(REF).first().hover();
  await opensApiBible(context, page, ".scripture-popover", "recuadro");

  await page.mouse.move(2, 2);
  await page
    .locator(".scripture-popover")
    .waitFor({ state: "hidden", timeout: 10_000 });
  await page.locator(".ProseMirror:visible").first().focus();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  // Pasted, as a copied note is: a production build has no data-test-id.
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/html",
      '<div data-scripture-block="true" class="scripture-block" data-scripture-ref="JHN.3.16" data-translation-id="NTV"><p class="scripture-block-reference">Juan 3:16</p><p class="scripture-block-text">[16] Texto de prueba.</p><p class="scripture-block-attribution">NTV</p></div>'
    );
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true
      })
    );
  });
  await opensApiBible(
    context,
    page,
    ".ProseMirror:visible .scripture-block",
    "bloque"
  );
  await context.close();
}
{
  const { context, page } = await openNote("inline");
  await page.locator(REF).first().click();
  await opensApiBible(context, page, ".scripture-inline-preview", "panel");
  await context.close();
}

await browser.close();
console.log(problems.length ? "NO-GREEN" : "GREEN: el crédito enlaza.");
process.exit(problems.length ? 1 : 0);
