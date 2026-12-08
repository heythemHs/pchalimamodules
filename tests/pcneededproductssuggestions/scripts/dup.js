// Duplicates product 1 from the BO product grid (row action "Duplicate").
const { chromium } = require('playwright');
(async () => {
  const [base, admin] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
  p.setDefaultTimeout(20000);
  await p.goto(`${base}/${admin}/`);
  await p.locator('input#email, input[name="email"]').first().fill('demo@prestashop.com');
  await p.locator('input[type=password]').first().fill('prestashop_demo');
  await Promise.all([p.waitForNavigation(), p.locator('button[type=submit], #submit_login').first().click()]);
  const prod = await p.locator('a[href*="sell/catalog/products"]:not([href*="create"])').first().getAttribute('href');
  await p.goto(new URL(prod, p.url()).href);
  const row = p.locator('tr', { has: p.locator('a', { hasText: 'Hummingbird printed t-shirt' }) }).first();
  await row.locator('.dropdown-toggle').last().click();
  await row.locator('a:has-text("Duplicate"), button:has-text("Duplicate")').first().click();
  await p.waitForTimeout(1500); const confirm = p.locator('.modal button.btn-confirm-submit:visible, .modal button:visible:has-text("Duplicate")').last();
  if (await confirm.count()) await Promise.all([p.waitForNavigation().catch(() => {}), confirm.click()]);
  await p.waitForLoadState('networkidle').catch(() => {});
  console.log('after duplicate url:', p.url().slice(0, 100));
  await p.screenshot({ path: __dirname + '/out/dup-' + base.slice(-4) + '.png' });
  await b.close();
})().catch((e) => { console.log('ERR', e.message.split('\n')[0]); process.exit(1); });
