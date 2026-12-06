const { readFileSync } = require('node:fs');
const { chromium } = require('@playwright/test');

(async () => {
  const ticket = JSON.parse(
    readFileSync('C:\\Users\\Admin\\AppData\\Local\\Temp\\opencode\\ticket.json', 'utf8'),
  );
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  try {
    await page.goto('http://127.0.0.1:5173/login', { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(async ({ url, size, headers }) => {
      const bytes = new Uint8Array(size);
      bytes.set(new TextEncoder().encode('%PDF-1.4\n'));
      const file = new File([bytes], 'check.pdf', { type: 'application/pdf' });
      try {
        const response = await fetch(url, {
          method: 'PUT',
          headers,
          body: file,
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        });
        const text = await response.text();
        return { status: response.status, ok: response.ok, body: text.slice(0, 300) };
      } catch (error) {
        return { error: String(error && error.message ? error.message : error) };
      }
    }, ticket);
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
})();
