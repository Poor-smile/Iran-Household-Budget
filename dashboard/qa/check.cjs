'use strict';

// node dashboard/qa/check.cjs [--strict] with the local dashboard running.
const {chromium} = require('playwright');
const {AxeBuilder} = require('@axe-core/playwright');

const strict = process.argv.includes('--strict');
let stage = 'DASHBOARD_URL must be http://127.0.0.1[:port]/';

async function launch() {
  stage = 'launch Chromium (install Playwright Chromium, Chrome or Edge)';
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({channel, args: ['--disable-background-networking']});
    } catch (error) {
      if (channel === 'msedge') throw error;
    }
  }
}

async function check(browser, url, viewport) {
  stage = 'create browser context';
  const context = await browser.newContext({
    viewport, locale: 'fa-IR', serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  try {
    // Do not let a redirected request bypass the local-only route.
    await context.route('**/*', async route => {
      const request = route.request();
      if (new URL(request.url()).origin !== url.origin || request.method() !== 'GET') {
        return route.abort();
      }
      const response = await route.fetch({maxRedirects: 0}).catch(() => null);
      if (!response || response.status() >= 300 && response.status() < 400) return route.abort();
      await route.fulfill({response});
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    stage = 'load local trends page and annual table';
    await page.goto(new URL("/trends.html",url).href, {waitUntil: 'domcontentloaded'});
    await page.locator('#rows tbody tr').first().waitFor({state:'attached',timeout: 30000});

    stage = 'check Persian typography, numerals and page width';
    const checks = await page.evaluate(async () => {
      await document.fonts.ready;
      const root = document.documentElement;
      const style = getComputedStyle(document.body);
      const years = [...document.querySelectorAll('#rows tbody td:first-child')];
      return {
        rtl: root.lang.split('-')[0] === 'fa' && style.direction === 'rtl',
        font: style.fontFamily.startsWith('Vazirmatn') &&
          [...document.fonts].some(face => face.family === 'Vazirmatn' && face.status === 'loaded'),
        years: years.length > 0 && years.every(td => /^[۰-۹]{4}$/.test(td.textContent.trim())),
        width: root.scrollWidth <= root.clientWidth + 1,
      };
    });
    const failures = Object.keys(checks).filter(key => !checks[key]);

    stage = 'keyboard navigation to methodology dialog and focus return';
    const navStops = await page.locator('#dashboardNav a').count();
    for (let i = 0; i < navStops + 2 && !await page.locator('#pageInfo:focus').count(); i++) {
      await page.keyboard.press('Tab');
    }
    if (!await page.locator('#pageInfo:focus').count()) throw new Error();
    await page.keyboard.press('Enter');
    await page.locator('#pageGuide[open] #guideBody p').first().waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#pageGuide').waitFor({state: 'hidden'});
    if (!await page.locator('#pageInfo:focus').count()) failures.push('focus-return');

    stage = 'run axe';
    const {violations, incomplete} = await new AxeBuilder({page}).analyze();
    const summarize = ({id, impact, nodes}) => ({id, impact, count: nodes.length});
    console.log(JSON.stringify({
      viewport, failures, findings: violations.map(summarize), manualReview: incomplete.map(summarize),
    }));
    if (failures.length || (strict && violations.length)) process.exitCode = 1;
  } finally {
    await context.close();
  }
}

async function main() {
  const url = new URL(process.env.DASHBOARD_URL || 'http://127.0.0.1:8741/');
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw new Error();
  const browser = await launch();
  try {
    for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}]) {
      await check(browser, url, viewport);
    }
  } finally {
    await browser.close();
  }
}

main().catch(() => {
  // Error details from browser APIs can include URLs and fragments of page data.
  console.error('Dashboard QA failed at step:', stage);
  process.exitCode = 1;
});
