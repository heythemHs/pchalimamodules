// End-to-end test of pcneededproductssuggestions on one PrestaShop instance.
// usage: node bo_fo.js <label> <baseUrl> <tokensJson> [phase]
// phase: "single" (default) creates rules and tests FO; "multi" tests multistore behaviour.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [label, base, tokensJson, phase = 'single', shop2Url = ''] = process.argv.slice(2);
const tokens = JSON.parse(tokensJson);
const ADMIN = base + '/' + (process.env.ADMIN_DIR || 'admin123') + '/';
const OUT = path.join(__dirname, 'out', label + '-' + phase);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const consoleErrors = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' -- ' + detail : ''));
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true }).catch(() => {});
}
const PHP_ERR = /(<b>(Notice|Warning|Fatal error|Deprecated)<\/b>|Uncaught |Whoops, looks like something went wrong|SmartyCompilerException)/i;
async function phpErrors(page) {
  const html = await page.content();
  const m = html.match(PHP_ERR);
  if (!m) return '';
  const i = html.indexOf(m[0]);
  return html.slice(Math.max(0, i - 100), i + 400).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}
async function check(page, name) {
  const err = await phpErrors(page);
  record(name + ' (no PHP error)', !err, err);
  await shot(page, name.replace(/[^a-z0-9]+/gi, '_'));
}

async function login(page) {
  await page.goto(ADMIN);
  await page.waitForLoadState('domcontentloaded');
  const email = page.locator('input#email, input[name="email"], input[name="login_form[email]"]').first();
  await email.fill('demo@prestashop.com');
  await page.locator('input[type="password"]').first().fill('prestashop_demo');
  await Promise.all([
    page.waitForNavigation({ timeout: 60000 }).catch(() => {}),
    page.locator('button[type="submit"], #submit_login').first().click(),
  ]);
  await page.waitForLoadState('networkidle').catch(() => {});
  record('BO login', !/controller=AdminLogin|\/login/.test(page.url()), page.url());
}

const urls = {};
const rulesUrl = () => urls.rules;
const configUrl = () => urls.config;
// Real BO links (legacy tokens on 1.7/8, CSRF tokens on 9) taken from the BO itself.
async function discover(page) {
  const abs = (h) => new URL(h, page.url()).href;
  urls.rules = abs(await page.locator('a[href*="controller=AdminPcnpsRule"]').first().getAttribute('href'));
  urls.products = abs(await page.locator('a[href*="sell/catalog/products"]:not([href*="create"]), a[href*="controller=AdminProducts"]').first().getAttribute('href'));
  await page.goto(urls.rules);
  urls.config = abs(await page.locator('a[href*="configure=pcneededproductssuggestions"]').first().getAttribute('href'));
  urls.config = urls.config.replace(/&pcnps_page=help/, '');
  console.log('URLs', JSON.stringify(urls));
}

async function pick(page, field, term, nameRegex) {
  const picker = page.locator(`[data-pcnps-picker]:has(input[name="${field}"])`);
  if (await picker.locator('[data-pcnps-picker-selected]').isVisible()) {
    await picker.locator('[data-pcnps-picker-clear]').click();
  }
  const input = picker.locator('[data-pcnps-picker-input]');
  await input.fill(term);
  const option = picker.locator('[role="option"]', { hasText: nameRegex }).first();
  await option.waitFor({ timeout: 15000 });
  await option.dispatchEvent('mousedown');
  const target = field === 'id_product_source' ? 'id_product_attribute_source' : 'id_product_attribute_needed';
  // wait for combinations to load (if any)
  await page.waitForTimeout(1500);
  return page.locator('#' + target + ' option').count();
}

async function submitRule(page) {
  await Promise.all([
    page.waitForNavigation({ timeout: 60000 }).catch(() => {}),
    page.locator('button[name="submitAddpcnps_rule"]').first().click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
}

async function createRule(page, opts) {
  await page.goto(rulesUrl() + '&addpcnps_rule');
  const combisSource = await pick(page, 'id_product_source', opts.sourceTerm, opts.sourceName);
  if (opts.sourceCombiIndex !== undefined) {
    await page.selectOption('#id_product_attribute_source', { index: opts.sourceCombiIndex });
  }
  const combisNeeded = await pick(page, 'id_product_needed', opts.neededTerm, opts.neededName);
  if (opts.neededCombiIndex !== undefined) {
    await page.selectOption('#id_product_attribute_needed', { index: opts.neededCombiIndex });
  }
  await page.fill('input[name="ratio"]', opts.ratio);
  await page.selectOption('select[name="qty_mode"]', opts.mode);
  if (opts.required === false) {
    await page.check('#is_required_off', { force: true });
  }
  if (opts.note) {
    await page.locator('input[name^="label_"]').first().fill(opts.note);
  }
  if (opts.shops) {
    // multistore: shop association tree - untick every shop then tick the wanted ones
    const boxes = page.locator('input[name^="checkBoxShopAsso_pcnps_rule["]');
    const n = await boxes.count();
    for (let i = 0; i < n; i += 1) {
      const v = await boxes.nth(i).getAttribute('value');
      const want = opts.shops.includes(Number(v)) || (opts.shops.includes('other') && v !== '1');
      if ((await boxes.nth(i).isChecked()) !== want) await boxes.nth(i).click({ force: true });
    }
  }
  await submitRule(page);
  return { combisSource, combisNeeded };
}

async function bo(page) {
  // Sidebar menu entry
  await page.goto(rulesUrl());
  await check(page, 'BO rules list');
  const menu = await page.locator('a[href*="AdminPcnpsRule"]').count();
  record('BO menu entry Catalog > Needed products present', menu > 0, 'links=' + menu);

  // Rule 1: t-shirt -> mug, per unit 1.5, with note
  const r1 = await createRule(page, {
    sourceTerm: 'Hummingbird printed t', sourceName: /Hummingbird printed t-shirt/,
    neededTerm: 'best is yet', neededName: /Mug The best/,
    ratio: '1,5', mode: 'per_unit', note: 'Needed for the first installation',
  });
  record('Source combinations loaded via AJAX', r1.combisSource > 1, 'options=' + r1.combisSource);
  let ok = await page.locator('.alert-success').count();
  await check(page, 'BO create rule 1');
  record('Rule 1 created (per unit 1,5)', ok > 0, await page.locator('.alert-danger').innerText().catch(() => ''));

  // Rule 2: t-shirt -> notebook specific combination, fixed 2, recommended
  const r2 = await createRule(page, {
    sourceTerm: 'Hummingbird printed t', sourceName: /Hummingbird printed t-shirt/,
    neededTerm: 'fox notebook', neededName: /Mountain fox notebook/, neededCombiIndex: 2,
    ratio: '2', mode: 'fixed', required: false,
  });
  ok = await page.locator('.alert-success').count();
  record('Needed combinations loaded via AJAX', r2.combisNeeded > 1, 'options=' + r2.combisNeeded);
  record('Rule 2 created (fixed 2, combination)', ok > 0, await page.locator('.alert-danger').innerText().catch(() => ''));

  // Rule 3: only for one source combination -> sweater cushion
  await createRule(page, {
    sourceTerm: 'Hummingbird printed t', sourceName: /Hummingbird printed t-shirt/, sourceCombiIndex: 2,
    neededTerm: 'Brown bear cush', neededName: /Brown bear cushion/,
    ratio: '1', mode: 'per_unit',
  });
  ok = await page.locator('.alert-success').count();
  record('Rule 3 created (one source combination)', ok > 0, await page.locator('.alert-danger').innerText().catch(() => ''));

  // Validation: duplicate of rule 1
  await createRule(page, {
    sourceTerm: 'Hummingbird printed t', sourceName: /Hummingbird printed t-shirt/,
    neededTerm: 'best is yet', neededName: /Mug The best/,
    ratio: '1', mode: 'per_unit',
  });
  let err = await page.locator('.alert-danger').innerText().catch(() => '');
  record('Duplicate rule rejected', /already exists/i.test(err), err.slice(0, 150));
  await shot(page, 'BO_duplicate_rejected');

  // Validation: same product, bad ratio
  await createRule(page, {
    sourceTerm: 'Mug The adv', sourceName: /Mug The adventure/,
    neededTerm: 'Mug The adv', neededName: /Mug The adventure/,
    ratio: '0', mode: 'per_unit',
  });
  err = await page.locator('.alert-danger').innerText().catch(() => '');
  record('Same product + ratio 0 rejected', /cannot need itself/i.test(err) && /ratio/i.test(err), err.slice(0, 200));

  // List
  await page.goto(rulesUrl());
  const rows = await page.locator('table.pcnps_rule tbody tr').count();
  record('List shows 3 rules', rows === 3, 'rows=' + rows);
  await check(page, 'BO rules list filled');

  // Filter by product name
  await page.goto(rulesUrl() + '&submitFilterpcnps_rule=1&pcnps_ruleFilter_psl!name=t-shirt');
  await check(page, 'BO rules list filtered');

  // Toggle status of first row
  const statusLink = page.locator('table.pcnps_rule tbody tr').first().locator('a[href*="statuspcnps_rule"]');
  if (await statusLink.count()) {
    await statusLink.first().click();
    await page.waitForLoadState('domcontentloaded');
    await check(page, 'BO toggle status');
    await page.locator('table.pcnps_rule tbody tr').first().locator('a[href*="statuspcnps_rule"]').first().click();
    await page.waitForLoadState('domcontentloaded');
  } else {
    record('Status toggle link present', false);
  }

  // Edit rule 1
  await page.goto(rulesUrl() + '&updatepcnps_rule&id_pcnps_rule=1');
  await check(page, 'BO edit rule form');
  const ratioVal = await page.inputValue('input[name="ratio"]').catch(() => '');
  record('Edit form shows ratio 1.5', ratioVal === '1.5', ratioVal);

  // Settings
  await page.goto(configUrl());
  await check(page, 'BO module settings');
  await page.check('#PCNEEDEDPRODUCTSSUGGESTIONS_CART_REMINDER_on', { force: true });
  await Promise.all([
    page.waitForNavigation().catch(() => {}),
    page.locator('button[name="submitPcnpsConfig"]').first().click(),
  ]);
  const saved = await page.locator('.alert-success, .module_confirmation').count();
  record('Settings saved (cart reminder on)', saved > 0);
  await check(page, 'BO settings saved');

  // Invalid settings
  await page.fill('input[name="PCNEEDEDPRODUCTSSUGGESTIONS_MAX_ITEMS"]', '99');
  await Promise.all([
    page.waitForNavigation().catch(() => {}),
    page.locator('button[name="submitPcnpsConfig"]').first().click(),
  ]);
  err = await page.locator('.alert-danger, .module_error').innerText().catch(() => '');
  record('Invalid max items rejected', /1 to 20/.test(err), err.slice(0, 120));

  // Help
  await page.goto(configUrl() + '&pcnps_page=help');
  await check(page, 'BO help page');

  // AJAX GET must be refused, POST works
  const getResp = await page.request.get(rulesUrl() + '&ajax=1&action=searchProducts&q=mug');
  record('AJAX search refuses GET (405)', getResp.status() === 405, 'status=' + getResp.status());
  const postResp = await page.request.post(rulesUrl(), { form: { ajax: '1', action: 'searchProducts', q: 'mug' } });
  const json = await postResp.json().catch(() => null);
  record('AJAX search POST returns products', !!json && json.results && json.results.length >= 3, JSON.stringify(json).slice(0, 120));
  const noTok = await page.request.post(ADMIN + 'index.php?controller=AdminPcnpsRule', { form: { ajax: '1', action: 'searchProducts', q: 'mug' } });
  const body = await noTok.text();
  record('AJAX search without token gives no results', !/"results":\[\{/.test(body), 'status=' + noTok.status());
}

async function boProductPage(page) {
  // legacy route redirects to the Symfony product page (1.7/8 v1, 9 v2)
  await page.goto(urls.products);
  await page.waitForLoadState('networkidle').catch(() => {});
  await Promise.all([
    page.waitForNavigation({ timeout: 60000 }).catch(() => {}),
    page.locator('a', { hasText: 'Hummingbird printed t-shirt' }).first().click(),
  ]);
  await page.waitForLoadState('networkidle').catch(() => {});
  await check(page, 'BO product page');
  // open modules tab if any
  const tab = page.locator('a[href="#hooks"], #product_extra_modules-tab-nav a, a#product_extra_modules-tab, [data-target="#product_extra_modules-tab"], a:has-text("Modules")').first();
  if (await tab.count()) {
    await tab.click().catch(() => {});
    await page.waitForTimeout(2500);
    // 1.7/8 v1: module list with button per module
    const btn = page.locator('[data-target*="pcneededproductssuggestions"], button:has-text("PC Needed"), a:has-text("PC Needed")').first();
    if (await btn.count()) { await btn.click().catch(() => {}); await page.waitForTimeout(3000); }
  }
  const html = await page.content();
  let inFrame = false;
  for (const f of page.frames()) {
    const c = await f.content().catch(() => '');
    if (/pcnps/.test(c)) inFrame = true;
  }
  record('BO product page shows the module section', /pcnps/.test(html) || inFrame);
  await shot(page, 'BO_product_page_module');
}

async function fo(page, shopBase, expectBlock = true, tag = 'FO') {
  await follow(page, shopBase + '/index.php?id_product=1&controller=product&id_lang=1');
  await check(page, tag + ' product page');
  const block = page.locator('section[data-pcnps][data-context="product"]');
  const n = await block.count();
  record(tag + ' product block ' + (expectBlock ? 'present' : 'absent'), expectBlock ? n === 1 : n === 0, 'count=' + n);
  if (!expectBlock || !n) return;

  const visible = await block.locator('[data-pcnps-item]:visible').count();
  const total = await block.locator('[data-pcnps-item]').count();
  record(tag + ' 3 items rendered, 2 visible for default combination', total === 3 && visible === 2, `total=${total} visible=${visible}`);
  const cssLoaded = await page.evaluate(() => [...document.styleSheets].some((sh) => {
    try { return [...sh.cssRules].some((r) => r.selectorText && r.selectorText.includes('.pcnps')); } catch (e) { return false; }
  }) && !!(window.pcnps && window.pcnps.i18n));
  record(tag + ' front.css/js loaded', cssLoaded > 0);

  const mugItem = block.locator('[data-pcnps-item]', { hasText: 'Mug The best' });
  const q1 = await mugItem.locator('[data-pcnps-qty]').innerText();
  record(tag + ' suggested qty for 1 unit at ratio 1.5 = 2', q1.trim() === '2', q1);
  const note = await mugItem.locator('.pcnps__label').innerText().catch(() => '');
  record(tag + ' note shown', /first installation/.test(note), note);

  // change quantity to 3 -> 5 (ceil 4.5)
  const qty = page.locator('#quantity_wanted');
  await qty.fill('3');
  await qty.dispatchEvent('change');
  await page.waitForTimeout(2500);
  const q3 = await block.locator('[data-pcnps-item]', { hasText: 'Mug The best' }).locator('[data-pcnps-qty]').innerText().catch(() => '?');
  record(tag + ' qty follows quantity input (3 x 1.5 = 5)', q3.trim() === '5', q3);
  const fixedQ = await page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'notebook' }).locator('[data-pcnps-qty]').innerText().catch(() => '?');
  record(tag + ' fixed rule qty stays 2', fixedQ.trim() === '2', fixedQ);

  // change combination -> rule 3 shown? rule 3 was bound to the 2nd combination in the select list (index 2)
  const groupSelect = page.locator('select[name="group[1]"]').first();
  if (await groupSelect.count()) {
    const n = await groupSelect.locator('option').count();
    let okAll = true; const seen = [];
    for (let i = 0; i < n; i += 1) {
      await groupSelect.selectOption({ index: i });
      await page.waitForTimeout(3500);
      const ipa = await page.locator('section[data-pcnps]').getAttribute('data-source-ipa').catch(() => '?');
      const bear = await page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'Brown bear' }).isVisible().catch(() => false);
      const vis = await page.locator('section[data-pcnps] [data-pcnps-item]:visible').count();
      seen.push(`ipa${ipa}:bear=${bear},visible=${vis}`);
      if (bear !== (ipa === '2') || vis !== (ipa === '2' ? 3 : 2)) okAll = false;
    }
    // S + Black = ipa 2
    await groupSelect.selectOption({ index: 0 });
    await page.waitForTimeout(3000);
    const black = page.locator('input[type="radio"][name="group[2]"][value="11"]').first();
    if (await black.count()) {
      await black.check({ force: true });
      await page.waitForTimeout(3500);
      const ipa = await page.locator('section[data-pcnps]').getAttribute('data-source-ipa').catch(() => '?');
      const bear = await page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'Brown bear' }).isVisible().catch(() => false);
      seen.push(`ipa${ipa}:bear=${bear}`);
      if (ipa !== '2' || !bear) okAll = false;
      await shot(page, tag + '_combination_S_black');
      const white = page.locator('input[type="radio"][name="group[2]"][value="8"]').first();
      await white.check({ force: true });
      await page.waitForTimeout(3000);
    } else { okAll = false; seen.push('no Black radio'); }
    record(tag + ' combination-specific rule shown only for its combination (ipa 2)', okAll, seen.join(' '));
    await groupSelect.selectOption({ index: 0 });
    await page.waitForTimeout(3000);
  }

  // Add one needed product (quantity back to 1 first)
  await page.fill('#quantity_wanted', '1');
  await page.locator('#quantity_wanted').dispatchEvent('change');
  await page.waitForTimeout(2500);
  const cartCountBefore = await cartCount(page, shopBase);
  const addBtn = page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'Mug The best' }).locator('[data-pcnps-add]');
  await addBtn.click();
  await page.waitForTimeout(4000);
  const msg = await page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'Mug The best' }).locator('[data-pcnps-message]').innerText().catch(() => '');
  await shot(page, tag + '_after_add_needed');
  const cartCountAfter = await cartCount(page, shopBase);
  record(tag + ' "Add to cart" adds the needed product', cartCountAfter > cartCountBefore, `before=${cartCountBefore} after=${cartCountAfter} msg=${msg}`);
  // close modal if any
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(1000);

  // Add with this product
  await follow(page, shopBase + '/index.php?id_product=1&controller=product&id_lang=1');
  const box = page.locator('section[data-pcnps] [data-pcnps-item]', { hasText: 'notebook' }).locator('[data-pcnps-with]');
  if (await box.count()) {
    await box.check();
    const before = await cartCount(page, shopBase);
    await page.locator('.add-to-cart, [data-button-action="add-to-cart"]').first().click();
    await page.waitForTimeout(6000);
    const after = await cartCount(page, shopBase);
    record(tag + ' "Add with this product" adds main + needed (+3 qty)', after - before === 3, `before=${before} after=${after}`);
    await shot(page, tag + '_add_with_product');
  } else {
    record(tag + ' "Add with this product" checkbox present', false);
  }

  // Cart page reminder
  await follow(page, shopBase + '/index.php?controller=cart&action=show');
  await check(page, tag + ' cart page');
  const slot = await page.locator('[data-pcnps-cart-slot]').count();
  record(tag + ' cart reminder slot present', slot === 1, 'slot=' + slot);
  let reminder = await page.locator('[data-pcnps-cart-slot] [data-pcnps-item]').count();
  record(tag + ' cart reminder empty when every need is covered', reminder === 0, 'items=' + reminder);
  // add 2 more t-shirts (total 3): 3 x 1.5 = 5 mugs needed, 2 in cart -> 3 missing
  await follow(page, shopBase + '/index.php?id_product=1&controller=product&id_lang=1');
  await page.fill('#quantity_wanted', '2');
  await page.locator('.add-to-cart, [data-button-action="add-to-cart"]').first().click();
  await page.waitForTimeout(5000);
  await follow(page, shopBase + '/index.php?controller=cart&action=show');
  await check(page, tag + ' cart page with missing items');
  const items = page.locator('[data-pcnps-cart-slot] [data-pcnps-item]');
  const texts = (await items.allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  const missing = await items.first().locator('[data-pcnps-qty]').innerText().catch(() => '?');
  record(tag + ' cart reminder shows mug missing 3', texts.length === 1 && /best is yet/.test(texts[0]) && missing.trim() === '3', texts.join(' | ').slice(0, 200));
  // add from the reminder: it must refresh and disappear
  const before = await cartCount(page, shopBase);
  await items.first().locator('[data-pcnps-add]').click().catch(() => {});
  await page.waitForTimeout(6000);
  const after = await cartCount(page, shopBase);
  reminder = await page.locator('[data-pcnps-cart-slot] [data-pcnps-item]').count();
  record(tag + ' add from reminder adds 3 and the reminder refreshes to empty', after - before === 3 && reminder === 0, `before=${before} after=${after} remaining=${reminder}`);
  await shot(page, tag + '_cart_after_reminder_add');
}

async function follow(page, url) {
  await page.goto(url);
  const moved = page.locator('a', { hasText: /^http/ });
  if ((await page.content()).includes('This page has moved') && await moved.count()) {
    await page.goto(await moved.first().getAttribute('href'));
  }
  await page.waitForLoadState('networkidle').catch(() => {});
}

async function cartCount(page, shopBase) {
  const p = await page.context().newPage();
  try {
    await follow(p, shopBase + '/index.php?controller=cart&action=show');
    return await p.evaluate(() => (window.prestashop && window.prestashop.cart ? window.prestashop.cart.products_count : -1));
  } finally {
    await p.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|ERR_TUNNEL_CONNECTION_FAILED|unload is not allowed|ERR_CONNECTION/.test(m.text())) consoleErrors.push(page.url() + ' :: ' + m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(page.url() + ' :: pageerror ' + e.message));
  page.setDefaultTimeout(30000);
  context.on('response', (r) => { if (r.status() >= 400 && /localhost/.test(r.url())) consoleErrors.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 160)); });
  try {
    await login(page);
    await discover(page);
    if (phase === 'single') {
      await bo(page);
      await boProductPage(page);
      const fop = await context.newPage();
      fop.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|ERR_TUNNEL_CONNECTION_FAILED|unload is not allowed|ERR_CONNECTION/.test(m.text())) consoleErrors.push(fop.url() + ' :: ' + m.text()); });
      fop.on('pageerror', (e) => consoleErrors.push(fop.url() + ' :: pageerror ' + e.message));
      await fo(fop, base);
    } else if (phase === 'bopfo') {
      await boProductPage(page);
      await fo(page, base);
    } else if (phase === 'fo') {
      await fo(page, base);
    } else if (phase === 'multi') {
      await page.goto(rulesUrl());
      await check(page, 'MS BO rules list (all shops)');
      const shopsCol = await page.locator('table.pcnps_rule thead').innerText().catch(() => '');
      record('MS list has Shops column', /Shops/i.test(shopsCol), shopsCol.replace(/\s+/g, ' ').slice(0, 200));
      await page.goto(rulesUrl() + '&updatepcnps_rule&id_pcnps_rule=1');
      await check(page, 'MS BO edit form');
      const tree = await page.locator('input[name^="checkBoxShopAsso_pcnps_rule["]').count();
      record('MS edit form has shop association tree', tree >= 2, 'boxes=' + tree);
      await page.goto(configUrl());
      await check(page, 'MS BO module settings (all shops)');
      const fop = await context.newPage();
      fop.on('pageerror', (e) => consoleErrors.push(fop.url() + ' :: pageerror ' + e.message));
      // shop 1 keeps rules, shop 2 does not have them (rules created before shop 2 existed)
      await fo(fop, base, true, 'MS-shop1');
      const fop2 = await (await browser.newContext()).newPage();
      fop2.on('pageerror', (e) => consoleErrors.push(fop2.url() + ' :: pageerror ' + e.message));
      await fo(fop2, shop2Url, false, 'MS-shop2-before');
      // Associate rule 1 with both shops through the form
      await page.goto(rulesUrl() + '&updatepcnps_rule&id_pcnps_rule=1');
      const boxes = page.locator('input[name^="checkBoxShopAsso_pcnps_rule["]');
      for (let i = 0; i < await boxes.count(); i += 1) {
        if (!(await boxes.nth(i).isChecked())) await boxes.nth(i).click({ force: true });
      }
      await submitRule(page);
      record('MS rule 1 saved with both shops', (await page.locator('.alert-success').count()) > 0,
        await page.locator('.alert-danger').innerText().catch(() => ''));
      await shot(page, 'MS_rule_saved_both_shops');
      // New rule only in shop 2
      await createRule(page, {
        sourceTerm: 'Hummingbird printed t', sourceName: /Hummingbird printed t-shirt/,
        neededTerm: 'Today is a good day', neededName: /Mug Today/,
        ratio: '1', mode: 'per_unit', shops: ['other'],
      });
      record('MS rule 4 created for shop 2 only', (await page.locator('.alert-success').count()) > 0,
        await page.locator('.alert-danger').innerText().catch(() => ''));
      await page.goto(rulesUrl());
      await check(page, 'MS BO rules list after association');
      const fop3 = await (await browser.newContext()).newPage();
      fop3.on('pageerror', (e) => consoleErrors.push(fop3.url() + ' :: pageerror ' + e.message));
      await follow(fop3, shop2Url + '/index.php?id_product=1&controller=product&id_lang=1');
      await check(fop3, 'MS-shop2 product page after association');
      const items2 = await fop3.locator('section[data-pcnps] [data-pcnps-item]').allInnerTexts();
      const txt = items2.join(' | ');
      record('MS shop2 shows rule 1 (mug best) + rule 4 (mug today), not rule 2', /best is yet/.test(txt) && /Today/.test(txt) && !/notebook/.test(txt), txt.replace(/\s+/g, ' ').slice(0, 200));
      const fop4 = await (await browser.newContext()).newPage();
      await follow(fop4, base + '/index.php?id_product=1&controller=product&id_lang=1');
      const items1 = (await fop4.locator('section[data-pcnps] [data-pcnps-item]').allInnerTexts()).join(' | ');
      record('MS shop1 does not show shop-2-only rule', !/Today is a good day/.test(items1), items1.replace(/\s+/g, ' ').slice(0, 200));
      // Shop context: shop 2
      await page.goto(rulesUrl() + '&updatepcnps_rule&id_pcnps_rule=1');
      const values = await page.locator('input[name^="checkBoxShopAsso_pcnps_rule["]').evaluateAll((els) => els.map((e) => e.value));
      const shop2 = values.find((v) => v !== '1');
      await page.goto(rulesUrl() + '&setShopContext=s-' + shop2);
      await check(page, 'MS BO rules list in shop 2 context');
      const rows2 = await page.locator('table.pcnps_rule tbody tr').count();
      record('MS shop 2 context lists only its 2 rules', rows2 === 2, 'rows=' + rows2);
      await page.goto(configUrl() + '&setShopContext=s-' + shop2);
      await check(page, 'MS BO settings in shop 2 context');
      await page.fill('input[name="PCNEEDEDPRODUCTSSUGGESTIONS_TITLE_1"]', 'Shop two title');
      await Promise.all([page.waitForNavigation().catch(() => {}), page.locator('button[name="submitPcnpsConfig"]').first().click()]);
      record('MS settings saved in shop 2 context', (await page.locator('.alert-success, .module_confirmation').count()) > 0,
        await page.locator('.alert-danger, .module_error').innerText().catch(() => ''));
      await page.goto(configUrl() + '&setShopContext=s-1');
      const t1 = await page.inputValue('input[name="PCNEEDEDPRODUCTSSUGGESTIONS_TITLE_1"]').catch(() => '?');
      record('MS shop 1 settings unchanged', t1 === 'You will also need', t1);
      await page.goto(configUrl() + '&setShopContext=');
      const p5 = await (await browser.newContext()).newPage();
      await follow(p5, shop2Url + '/index.php?id_product=1&controller=product&id_lang=1');
      const title2 = await p5.locator('section[data-pcnps] .pcnps__title').innerText().catch(() => '?');
      await follow(p5, base + '/index.php?id_product=1&controller=product&id_lang=1');
      const title1 = await p5.locator('section[data-pcnps] .pcnps__title').innerText().catch(() => '?');
      record('MS FO title per shop (shop2 custom, shop1 default)', /Shop two title/i.test(title2) && /You will also need/i.test(title1), `shop2="${title2}" shop1="${title1}"`);
      await page.goto(rulesUrl() + '&setShopContext=');
    }
  } catch (e) {
    record('Unexpected exception', false, e.stack.split('\n').slice(0, 3).join(' '));
    await shot(page, 'exception');
  }
  record('No JS console errors', consoleErrors.length === 0, consoleErrors.slice(0, 8).join('\n   '));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, consoleErrors }, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${label}/${phase}: ${results.length - failed} passed, ${failed} failed`);
})();
