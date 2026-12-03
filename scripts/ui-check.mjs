/**
 * Browser verification of the built LMS (run `npm run build` first):
 *   node scripts/ui-check.mjs [outDir] [--quick]
 *
 * Starts `vite preview`, signs in as every role and:
 *  1. screenshots each role's screens at desktop / tablet / phone sizes,
 *  2. runs the real workflows (registration + first payment, payment intake without a transaction number,
 *     teacher attendance save → reopen, recurring weekly timetable, sectioned reports + Excel, monthly Excel),
 *  3. proves the manager never sees money (navigation, URLs, on-screen text),
 *  4. sweeps every distinct button on every screen and flags buttons that do nothing,
 *  5. measures load and route timings,
 * and reports console errors and localization problems (English or broken date text on screen).
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import ExcelJS from "exceljs";

const OUT = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "ui-check-output";
const QUICK = process.argv.includes("--quick");
const PERF_ONLY = process.argv.includes("--perf-only");
const DIST = (() => { const i = process.argv.indexOf("--dist"); return i > 0 ? process.argv[i + 1] : null; })();
/** --lang ru: every screen in Russian with translation checks (untranslated text, missing keys, clipped labels). */
const LANG = (() => { const i = process.argv.indexOf("--lang"); return i > 0 ? process.argv[i + 1] : "uz"; })();
/** --only <regex>: run just the matching workflows (no screens, tasks, sweep or perf). */
const ONLY = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? new RegExp(process.argv[i + 1], "i") : null; })();
const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
mkdirSync(OUT, { recursive: true });

const SIZES = { desktop: { width: 1440, height: 900 }, tablet: { width: 768, height: 1024 }, phone: { width: 390, height: 844 } };
const BAD_TEXT = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|January|February|December|November|Monday|Wednesday|Loading|Search|Close|Previous|Next|undefined|NaN|null)\b|\bM\d{1,2} \d{1,2}\b/;
const MONEY_TEXT = /so'm|To'lov|Qarz|Tushum|Kvitansiya|Avans|narx/i;
/** Money actions the manager must never get (the manager reads money, never changes it). */
const MONEY_ACTION = /To'lov qabul qilish|Pulni qaytarish|To'lovni tuzatish|To'lovni bekor qilish|Tuzatish kiritish|Hisobotni tayyorlash|Tasdiqlash/;
const report = { lang: LANG, screens: [], workflows: [], tasks: [], consoleErrors: [], textProblems: [], overflow: [], deadButtons: [], buttonsChecked: 0, managerLeaks: [], perf: {}, harnessErrors: [], i18n: { untranslated: {}, missingKeys: [], clipped: [], placeholders: [] } };
const LOGIN_BUTTON = LANG === "ru" ? "Войти" : "Kirish";
/** Translation checks on the current page (both languages: no raw keys; Russian: no Uzbek UI words, nothing clipped). */
async function i18nCheck(page, name) {
  const r = await page.evaluate((lang) => {
    // Words that come from stored data (names, groups, rooms, topics, methods…) are not interface text.
    const data = new Set();
    try { for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)) || ""; for (const w of v.match(/[A-Za-z'ʻ’ʼ]{2,}/g) || []) data.add(w.toLowerCase()); } } catch {}
    const ALLOW = /^(kingdom|education|excel|email|mock|api|ielts|ctrl|lms|fastapi|url|id|ke|kv|tx|unit|general|zoom|docs|md|contracts|https|demo|uz|ru|pdf|xlsx|online|ok|vs|enter|o'zbekcha|director|manager|admin|teacher|student|demo)$/i;
    const out = { untranslated: [], clipped: [], placeholders: [], missing: [...(window.__i18nMissing || [])] };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement; if (!el || el.closest("script,style,svg,[aria-hidden=true],.sr-only-ignore")) continue;
      const t = n.textContent.replace(/\s+/g, " ").trim(); if (!t) continue;
      const box = el.getBoundingClientRect(); if (!box.width && !box.height && !el.closest(".sr-only")) continue;
      if (/\{\d\}|\{\d\|/.test(t)) out.placeholders.push(t.slice(0, 80));
      if (lang === "ru") {
        const words = (t.match(/[A-Za-z][A-Za-z'ʻ’ʼ]+/g) || []).filter((w) => w.length > 2 && !ALLOW.test(w) && !data.has(w.toLowerCase()));
        if (words.length && !seen.has(t)) { seen.add(t); out.untranslated.push(t.slice(0, 90)); }
      }
    }
    for (const a of document.querySelectorAll("[aria-label],[placeholder],[title]")) {
      for (const attr of ["aria-label", "placeholder", "title"]) { const t = a.getAttribute(attr); if (!t) continue;
        if (/\{\d\}/.test(t)) out.placeholders.push(`@${attr}: ${t.slice(0, 60)}`);
        if (lang === "ru") { const words = (t.match(/[A-Za-z][A-Za-z'ʻ’ʼ]+/g) || []).filter((w) => w.length > 2 && !ALLOW.test(w) && !data.has(w.toLowerCase())); if (words.length) out.untranslated.push(`@${attr}: ${t.slice(0, 80)}`); } }
    }
    // Clipped labels: controls and headers whose text does not fit (ellipsis or hidden overflow).
    for (const el of document.querySelectorAll("button, a, label, th, [role=tab], [role=option], h1, h2, h3, .badge, [data-slot=badge], legend")) {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (!r.width) continue;
      const clips = cs.textOverflow === "ellipsis" || cs.overflow === "hidden" || cs.overflowX === "hidden";
      if (clips && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim().length > 2) out.clipped.push(`${el.tagName.toLowerCase()}: ${el.textContent.trim().slice(0, 50)}`);
      for (const c of el.querySelectorAll(".truncate")) if (c.scrollWidth > c.clientWidth + 1 && c.textContent.trim().length > 2) out.clipped.push(`${el.tagName.toLowerCase()} .truncate: ${c.textContent.trim().slice(0, 50)}`);
    }
    return out;
  }, LANG).catch((e) => ({ untranslated: [], clipped: [], placeholders: [], missing: [], error: e.message }));
  if (r.untranslated.length && !/-uz$/.test(name)) report.i18n.untranslated[name] = r.untranslated; // "-uz" shots are deliberately Uzbek
  for (const m of r.missing) if (!report.i18n.missingKeys.includes(m)) report.i18n.missingKeys.push(m);
  if (LANG === "ru") for (const c of r.clipped) report.i18n.clipped.push(`${name}: ${c}`);
  for (const p of r.placeholders) report.i18n.placeholders.push(`${name}: ${p}`);
}
const log = (...a) => console.error(`[ui-check] ${a.join(" ")}`);
// A closed page can reject a pending Playwright promise; record it instead of crashing the whole run.
process.on("unhandledRejection", (e) => { report.harnessErrors.push(String(e?.message ?? e).split("\n")[0]); });

// Run vite's JS entry directly with node (no shell), so killing it really stops the server — even if the run crashes.
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--config", "vite.config.ts", "--port", String(PORT), "--strictPort", ...(DIST ? ["--outDir", DIST] : [])], { stdio: "pipe" });
const stopServer = () => { try { server.kill(); } catch { /* already gone */ } };
process.on("exit", stopServer);
process.on("uncaughtException", (e) => { console.error(e); stopServer(); process.exit(1); });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("preview did not start")), 30000);
  server.stdout.on("data", (d) => { if (String(d).includes(String(PORT))) { clearTimeout(t); resolve(); } });
});

// Uses the installed Microsoft Edge when available (no browser download needed), else Playwright's Chromium.
const launch = () => chromium.launch({ channel: process.env.UI_CHECK_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined) });
let browser = await launch();
async function session(username, size = "desktop", opts = {}) {
  if (!browser.isConnected()) { report.harnessErrors.push("browser disconnected — relaunched"); browser = await launch(); }
  const touch = opts.touch ?? false;
  const context = await browser.newContext({ viewport: SIZES[size], locale: "uz-UZ", timezoneId: "Asia/Tashkent", acceptDownloads: true, hasTouch: touch, isMobile: touch });
  if (LANG !== "uz") await context.addCookies([{ name: "kingdom_lang", value: LANG, url: BASE }]);
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") report.consoleErrors.push(`${username}@${size}: ${m.text()}`); });
  page.on("pageerror", (e) => report.consoleErrors.push(`${username}@${size} PAGEERROR: ${e.message}`));
  await page.goto(`${BASE}/login`);
  await page.fill("#username", username);
  await page.fill("#password", "demo1234");
  await page.getByRole("button", { name: LOGIN_BUTTON, exact: true }).click();
  await page.waitForSelector("main#main", { timeout: 15000 });
  return { context, page };
}
async function settle(page) { await page.waitForLoadState("networkidle"); await page.waitForTimeout(350); }
async function shot(page, name, path, opts = {}) {
  if (path) await page.goto(`${BASE}${path}`);
  await settle(page);
  const text = await page.locator("main").innerText().catch(() => "");
  const bad = text.match(BAD_TEXT);
  if (bad) report.textProblems.push(`${name}: "${bad[0]}"`);
  // Learning materials were removed (v2.6): no screen may mention them, in either language.
  const mat = (await page.locator("body").innerText().catch(() => "")).match(/material|материал/i);
  if (mat) report.textProblems.push(`${name}: materials text "${mat[0]}"`);
  // Page-wide horizontal scrolling is a layout bug (tables may scroll inside their own box).
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0);
  if (over > 1) {
    const culprits = await page.evaluate(() => {
      const W = document.documentElement.clientWidth; const out = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect(); if (r.right <= W + 1 || !r.width) continue;
        let p = el.parentElement, scrolls = false; for (; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") { scrolls = true; break; } }
        if (!scrolls) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} "${(el.textContent || "").trim().slice(0, 30)}" →${Math.round(r.right - W)}px`);
      }
      return out.slice(-3);
    }).catch(() => []);
    report.overflow.push(`${name}: ${over}px ${culprits.join(" | ")}`);
  }
  await i18nCheck(page, name);
  const file = join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: !!opts.full });
  report.screens.push(file);
  return text;
}
const slug = (p) => p.replace(/[/?=&]+/g, "_").replace(/^_/, "") || "root";

const PLAN = {
  "director.demo": { desktop: ["/dashboard", "/payments", "/debts", "/reports?section=accounting", "/students", "/students/s-1", "/groups", "/timetable?view=week", "/teachers", "/reports", "/reports?section=attendance", "/reports?section=expenses", "/settings", "/settings/billing", "/settings/branches", "/settings/calendar", "/settings/users", "/settings/roles", "/settings/general", "/settings/audit", "/courses", "/rooms"],
    tablet: ["/dashboard", "/debts", "/reports?section=payments"], phone: ["/dashboard", "/payments", "/reports"] },
  "manager.demo": { desktop: ["/dashboard", "/dashboard?branch=b-yun", "/students", "/students/s-1", "/students/s-1?tab=money", "/payments", "/debts", "/groups", "/groups/g-a1", "/timetable?view=week", "/teachers", "/courses", "/rooms", "/reports", "/reports?section=accounting", "/reports?section=attendance", "/reports?section=attendance&branch=b-chil"], tablet: ["/dashboard", "/reports"], phone: ["/dashboard", "/payments", "/debts", "/reports?section=accounting"] },
  "admin.demo": { desktop: ["/dashboard", "/students", "/students/s-1", "/students/s-1?tab=money", "/students/s-1?tab=courses", "/payments", "/debts", "/timetable?view=week", "/timetable?view=day", "/groups", "/groups/g-a1", "/teachers", "/rooms", "/reports", "/reports?section=accounting", "/reports?section=payments", "/reports?section=debts"],
    tablet: ["/dashboard", "/timetable?view=week", "/students", "/students/s-1", "/payments", "/reports"], phone: ["/dashboard", "/timetable", "/students", "/students/s-1", "/payments", "/debts", "/groups/g-a1", "/reports", "/reports?section=accounting"] },
  "teacher.demo": { desktop: ["/attendance", "/attendance?tab=week", "/attendance?tab=groups", "/attendance?tab=history"], tablet: ["/attendance"], phone: ["/attendance", "/attendance?tab=week", "/attendance?tab=groups"] },
  "student.demo": { phone: ["/dashboard", "/timetable", "/my/payments", "/my/courses", "/my/attendance"], desktop: ["/dashboard", "/my/payments"] },
};
/** Sign out and sign in as another demo user in the same page (same mock data). */
async function switchUser(page, username) {
  await page.getByRole("button", { name: "Foydalanuvchi menyusi" }).click();
  await page.getByRole("menuitem", { name: "Chiqish" }).click();
  await page.locator("#username").waitFor();
  await page.fill("#username", username); await page.fill("#password", "demo1234");
  await page.getByRole("button", { name: LOGIN_BUTTON, exact: true }).click();
  await page.waitForSelector("main#main");
}
/** Pick a course in the payment dialog when the student has several. */
async function pickCourse(dlg) {
  const group = dlg.getByRole("radiogroup", { name: "Qaysi kurs uchun" });
  if (await group.count()) await group.getByRole("radio").first().click();
}

if (!PERF_ONLY) {
// ---- 1. screens ----------------------------------------------------------------------
for (const [user, sizes] of Object.entries(ONLY ? {} : PLAN)) {
  for (const [size, paths] of Object.entries(sizes)) {
    const { context, page } = await session(user, size);
    for (const p of paths) {
      const text = await shot(page, `${user.split(".")[0]}-${size}-${slug(p)}`, p);
      if (user === "manager.demo") { const hit = text.match(MONEY_ACTION); if (hit) report.managerLeaks.push(`${p} @${size}: "${hit[0]}"`); }
    }
    await context.close();
  }
}

async function workflow(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  if (LANG !== "uz" && !/^i18n/.test(name)) return; // the other workflows use Uzbek labels; Russian runs check screens and language switching
  log("workflow:", name);
  try { await fn(); report.workflows.push(`PASS ${name}`); } catch (e) { const lines = e.message.split("\n"); report.workflows.push(`FAIL ${name}: ${lines[0]} ${lines.find((l) => /waiting for|getBy|locator\(/.test(l)) ?? ""}`.trim()); }
}
log("screens done:", report.screens.length);

// ---- 2. workflows ----------------------------------------------------------------------
await workflow("manager: no money anywhere; attendance journal is read-only (UI, URL)", async () => {
  const { context, page } = await session("manager.demo", "desktop");
  if (!page.url().endsWith("/dashboard")) throw new Error(`manager landed on ${page.url()}`);
  const nav = await page.locator("aside nav").innerText();
  for (const word of ["Davomat", "Hisobotlar", "Kurslar", "O'quvchilar"]) if (!nav.includes(word)) throw new Error(`nav misses ${word}`);
  for (const word of ["To'lovlar", "Qarzdorlar", "Sozlamalar", "Yozilishlar", "Oylik hisobot"]) if (nav.includes(word)) throw new Error(`nav shows ${word}`);
  if (/so'm/.test(await page.locator("main").innerText())) throw new Error("dashboard shows money");
  for (const p of ["/payments", "/debts", "/settings/billing", "/settings/roles", "/enrollments", "/payments?new=1"]) {
    await page.goto(`${BASE}${p}`); await settle(page);
    if (await page.getByText("Bu sahifa sizning rolingiz uchun emas").count()) throw new Error(`${p}: access-denied screen shown`);
    if (new URL(page.url()).pathname === p.split("?")[0]) throw new Error(`${p} was not redirected`);
  }
  await page.goto(`${BASE}/students/s-1?tab=money`); await settle(page);
  const profile = await page.locator("main").innerText();
  if (/so'm|To'lovlar|Qarz/.test(profile)) throw new Error("student profile shows money to the manager");
  await page.goto(`${BASE}/reports`); await settle(page);
  const reports = await page.locator("main").innerText();
  if (/Oylik hisobot|Excel yuklab olish|To'lovlar|Qarzdorlar/.test(reports)) throw new Error("reports offer a financial section");
  // Command palette search never offers money pages.
  await page.keyboard.press("Control+k"); await page.waitForTimeout(300);
  await page.keyboard.type("to'lov"); await page.waitForTimeout(400);
  const palette = page.locator("[role=dialog]");
  if (await palette.count() && /To'lovlar|Qarzdorlar|To'lov qabul/.test(await palette.innerText())) throw new Error("search offers money pages");
  await page.keyboard.press("Escape");
  // Dashboard shortcut → journal; a row opens the roster read-only; the group name opens its attendance history.
  await page.goto(`${BASE}/dashboard`); await settle(page);
  await page.getByRole("link", { name: "Davomat", exact: true }).first().click(); await settle(page);
  if (new URL(page.url()).pathname !== "/attendance") throw new Error(`Davomat shortcut opened ${page.url()}`);
  await page.getByRole("button", { name: "Kecha" }).click(); await settle(page);
  await shot(page, "flow-manager-attendance-journal");
  const row = page.locator("li[role=link]").first();
  await row.waitFor();
  const text = await row.innerText();
  if (!/Kiritilgan|Kiritilmagan|Hali boshlanmagan/.test(text)) throw new Error(`journal row has no status: ${text}`);
  await row.focus(); await page.keyboard.press("Enter"); await settle(page);
  if (!/\/lessons\//.test(page.url())) throw new Error(`journal row opened ${page.url()}`);
  if (await page.getByRole("button", { name: /^Saqlash/ }).isEnabled().catch(() => false)) throw new Error("manager can save attendance");
  await page.goBack(); await settle(page);
  await page.locator("li[role=link] a[href*='/groups/']").first().click(); await settle(page);
  if (!/\/groups\/.*tab=journal/.test(page.url())) throw new Error(`group link opened ${page.url()}`);
  await context.close();
});

await workflow("director: course price change persists after reload; manager sees no price", async () => {
  const { context, page } = await session("director.demo", "desktop");
  await page.goto(`${BASE}/courses`); await settle(page);
  await page.locator("tbody tr").first().getByRole("button").first().click();
  const dlg = page.locator("[role=dialog]");
  const price = dlg.getByLabel("Oylik narx");
  const before = Number((await price.inputValue()).replace(/\D/g, ""));
  const next = before + 10000;
  await price.fill(String(next));
  await dlg.getByRole("button", { name: "O'zgarishlarni saqlash" }).click();
  await page.waitForTimeout(600);
  await page.reload(); await settle(page);
  const cell = await page.locator("tbody tr").first().innerText();
  if (!cell.replace(/\D/g, "").includes(String(next))) throw new Error(`price ${next} not shown after reload: ${cell}`);
  report.workflows.push(`INFO director price: ${before} → ${next} (desktop 1440, after reload)`);
  await context.close();
  const m = await session("manager.demo", "desktop");
  await m.page.goto(`${BASE}/courses`); await settle(m.page);
  if (/Oylik narx|so'm/.test(await m.page.locator("main").innerText())) throw new Error("manager sees course prices");
  await m.context.close();
});

await workflow("phone 390: students rows, timetable Filtrlar, report section selector", async () => {
  const { context, page } = await session("admin.demo", "phone");
  await page.goto(`${BASE}/students?filter=debtors`); await settle(page);
  const card = page.locator("ul[aria-label=\"O'quvchilar ro'yxati\"] > li").first();
  await card.waitFor();
  const box = await card.boundingBox();
  const pay = card.getByRole("button", { name: /to'lov qabul qilish/i });
  const payBox = await pay.boundingBox();
  if (!payBox || payBox.x + payBox.width > 390) throw new Error("payment button is cut off");
  if (!/so'm/.test(await card.innerText())) throw new Error(`row hides the amount: ${await card.innerText()}`);
  if ((await page.evaluate(() => document.documentElement.scrollWidth)) > 392) throw new Error("students list scrolls sideways");
  await shot(page, "flow-phone-students");
  await pay.click(); await page.waitForTimeout(500);
  if (!(await page.locator("[role=dialog]").count())) throw new Error("payment button did not open the payment form");
  if (/\/students\/s-/.test(page.url())) throw new Error("payment button also opened the student card");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  await page.mouse.click(box.x + 40, box.y + box.height / 2); await settle(page);
  if (!/\/students\/s-/.test(page.url())) throw new Error(`tapping the row opened ${page.url()}`);
  await page.goto(`${BASE}/timetable`); await settle(page);
  if (await page.getByRole("combobox", { name: "Guruh" }).isVisible().catch(() => false)) throw new Error("timetable filters are not folded on the phone");
  await page.getByRole("button", { name: /^Filtrlar/ }).click(); await page.waitForTimeout(300);
  await page.getByRole("combobox", { name: "Xona" }).click(); await page.getByRole("option").nth(1).click();
  await page.getByRole("button", { name: "Ko'rsatish" }).click(); await page.waitForTimeout(300);
  const label = await page.getByRole("button", { name: /^Filtrlar/ }).getAttribute("aria-label");
  if (!/1 ta yoqilgan/.test(label ?? "")) throw new Error(`filter indicator: ${label}`);
  await shot(page, "flow-phone-timetable-filters");
  await page.goto(`${BASE}/reports`); await settle(page);
  if (await page.locator("nav[aria-label=\"Hisobot bo'limlari\"]").isVisible()) throw new Error("report tab strip still shown on the phone");
  await page.getByRole("combobox", { name: "Hisobot bo'limi" }).click(); await page.getByRole("option", { name: "Qarzlar" }).click(); await settle(page);
  if (!/section=debts/.test(page.url())) throw new Error(`section selector went to ${page.url()}`);
  await shot(page, "flow-phone-report-sections");
  await context.close();
});

await workflow("timetable: days follow the branch working days (week, day, recurring picker)", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week`); await settle(page);
  const heads = await page.getByRole("button", { name: /Kun ko'rinishida ochish/ }).count();
  if (heads !== 6) throw new Error(`week shows ${heads} days for a Mon–Sat branch`);
  await page.goto(`${BASE}/timetable?view=day&date=2026-12-05`); await settle(page); // Saturday
  await page.getByRole("button", { name: "Keyingi kun" }).click(); await settle(page);
  if (!/date=2026-12-07/.test(page.url())) throw new Error(`day view stepped to ${page.url()} instead of skipping Sunday`);
  await page.locator("header").getByRole("button", { name: "Dars qo'shish" }).click(); await page.waitForTimeout(400);
  const sunday = page.locator("[role=dialog]").getByRole("button", { name: /Yakshanba/ });
  if (await sunday.count() && await sunday.isEnabled()) throw new Error("recurring picker offers Sunday for a branch closed on Sunday");
  await context.close();
});

await workflow("monthly report: one document status, separate reconciliation, workbook says Qoralama", async () => {
  const { context, page } = await session("director.demo", "desktop");
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  const last = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  await page.goto(`${BASE}/reports?section=accounting&month=${last}`); await settle(page);
  const head = await page.locator("main header", { hasText: "Holati:" }).first().innerText();
  if (!/Holati:\s*Qoralama/.test(head)) throw new Error(`status not beside month/branch: ${head}`);
  const check = await page.locator("section[aria-label='Moslik tekshiruvi']").innerText();
  if (!/Hujjat tasdiqlanmagan/.test(check)) throw new Error(`reconciliation reads like approval: ${check}`);
  if (!/bu 0 emas/.test(await page.locator("main").innerText())) throw new Error("expenses card does not explain the missing source");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  if (!/-qoralama\.xlsx$/.test(download.suggestedFilename())) throw new Error(`draft file name: ${download.suggestedFilename()}`);
  await page.getByText("Excel fayl yuklab olindi").waitFor({ timeout: 5000 });
  await shot(page, "flow-report-status");
  await context.close();
});

await workflow("admin: register a student (compact form, course → group, first payment, receipt)", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/students?new=1`);
  const dlg = page.locator("[role=dialog]");
  await dlg.getByRole("button", { name: "Ro'yxatga olish" }).click();
  await dlg.getByText("Ismni kiriting").waitFor();
  await shot(page, "flow-register-validation");
  await dlg.getByLabel(/^Ism/).fill("Bekzod");
  await dlg.getByLabel(/^Familiya/).fill("Sinov");
  await dlg.getByLabel("Telefon raqami").fill("+998 90 555 44 33");
  if (await dlg.getByLabel("Otasining ismi").count()) throw new Error("optional fields are not folded away");
  await dlg.getByRole("radio", { name: /Ingliz tili/ }).click();
  await dlg.locator("tbody input[type=checkbox]:not([disabled])").first().check();
  await dlg.getByText("Birinchi to'lov muddati").first().waitFor();
  await dlg.getByRole("switch", { name: "Hozir to'lov qabul qilish" }).click();
  await dlg.getByRole("radio", { name: "Naqd pul" }).click();
  await dlg.getByText("Saqlanadi:").waitFor();
  await shot(page, "flow-register-filled", null, { full: true });
  await dlg.getByRole("button", { name: "Ro'yxatga olish" }).click();
  await page.getByText("ro'yxatga olindi").first().waitFor({ timeout: 5000 });
  if (!(await dlg.getByText(/KV-\d{4}-\d{6}/).count())) throw new Error("no receipt number");
  if (!(await dlg.getByText(/KE-\d+/).count())) throw new Error("no student ID");
  await shot(page, "flow-register-done");
  await context.close();
});

await workflow("admin: existing phone → offer to enroll that student instead of a duplicate", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/students`); await settle(page);
  const phone = (await page.locator("tbody tr").first().locator("td").nth(1).innerText()).trim();
  await page.goto(`${BASE}/students?new=1`);
  const dlg = page.locator("[role=dialog]");
  await dlg.getByLabel("Telefon raqami").fill(phone.replace(/\D/g, "").slice(-9));
  await dlg.getByText("Bu raqam bilan o'quvchi bor").waitFor({ timeout: 5000 });
  await shot(page, "flow-register-duplicate");
  await dlg.getByRole("button", { name: "Shu o'quvchini yangi kursga yozish" }).click();
  await page.getByText("Yangi kursga yozish").first().waitFor({ timeout: 5000 });
  if (!page.url().includes("/students/")) throw new Error("did not open the existing profile");
  await shot(page, "flow-register-duplicate-enroll");
  await context.close();
});
await workflow("admin: take a payment (student → course → amount → method) from the debtor list and see the list update", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/debts`); await settle(page);
  const before = await page.locator("tbody tr").count();
  await page.locator("tbody tr").first().getByRole("button", { name: "To'lov" }).click();
  const dlg = page.locator("[role=dialog]");
  for (const label of ["Qarz", "Oylik to'lov", "Muddati o'tgan", "Keyingi to'lov"]) await dlg.getByText(label, { exact: true }).first().waitFor();
  await pickCourse(dlg);
  await dlg.getByRole("button", { name: /Qarz summasini qo'yish/ }).click();
  await dlg.getByRole("radio", { name: "Plastik karta (Uzcard/Humo)" }).click();
  await dlg.getByText("Tekshiring va saqlang").waitFor();
  if (await dlg.getByText(/tranzaksiya raqami/i).count()) throw new Error("transaction number field is still shown");
  await dlg.getByText("Qoldiq qarz").waitFor();
  await shot(page, "flow-payment-filled");
  const confirm = dlg.getByRole("button", { name: /^Qabul qilish:/ });
  await confirm.dblclick();
  await dlg.getByText("To'lov qabul qilindi").first().waitFor({ timeout: 5000 });
  await shot(page, "flow-payment-receipt");
  await dlg.getByRole("button", { name: "Tayyor" }).click();
  await settle(page);
  const after = await page.locator("tbody tr").count();
  if (!(after < before || before === 50)) throw new Error(`debtor list did not update (${before} → ${after})`);
  await context.close();
});
await workflow("admin: payment intake on a phone validates amount and method", async () => {
  const { context, page } = await session("admin.demo", "phone");
  await page.goto(`${BASE}/payments?new=1`);
  const dlg = page.locator("[role=dialog]");
  await dlg.getByPlaceholder(/Ism, telefon/).fill("Saidov");
  await dlg.getByRole("option").first().click();
  for (const m of ["Naqd pul", "Plastik karta (Uzcard/Humo)", "Click", "Payme", "Bank o'tkazmasi"]) await dlg.getByRole("radio", { name: m }).waitFor();
  if (await dlg.getByRole("button", { name: /Bir oylik|Qarzni to'liq/ }).count()) throw new Error("amount presets still shown");
  await dlg.getByRole("button", { name: "To'lovni saqlash" }).click();
  await dlg.getByText("Summani kiriting").waitFor();
  await dlg.getByText("To'lov usulini tanlang").waitFor();
  const amount = dlg.getByRole("textbox", { name: "Summa", exact: true });
  for (const bad of ["0", "-1"]) {
    await amount.fill(bad);
    await dlg.getByText("Summa 0 dan katta bo'lishi kerak").waitFor({ timeout: 3000 }).catch(() => { throw new Error(`"${bad}" accepted: field shows ${bad}`); });
  }
  if ((await amount.inputValue()).replace(/\s/g, "") !== "-1") throw new Error(`"-1" became "${await amount.inputValue()}"`);
  // Save and cancel stay reachable on a phone.
  for (const b of ["To'lovni saqlash", "Bekor qilish"]) { const box = await dlg.getByRole("button", { name: b }).boundingBox(); if (!box || box.y + box.height > 844 || box.x < 0 || box.x + box.width > 390) throw new Error(`${b} is off-screen: ${JSON.stringify(box)}`); }
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sideways > 0) throw new Error(`page scrolls sideways by ${sideways}px`);
  await shot(page, "flow-payment-phone-validation");
  await context.close();
});

await workflow("admin: partial payment from the payments page — receipt, URL cleared, reload keeps it and does not reopen the form", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/payments?new=1`);
  const dlg = page.locator("[role=dialog]");
  await dlg.getByPlaceholder(/Ism, telefon/).fill("Saidov");
  await dlg.getByRole("option").first().click();
  await dlg.getByRole("radiogroup", { name: "Qaysi kurs uchun" }).waitFor();
  await pickCourse(dlg);
  await dlg.getByRole("textbox", { name: "Summa", exact: true }).fill("30000");
  await dlg.getByRole("radio", { name: "Payme" }).click();
  await shot(page, "flow-partial-before-save");
  await dlg.getByRole("button", { name: /^Qabul qilish:/ }).click();
  await dlg.getByText("To'lov qabul qilindi").first().waitFor({ timeout: 5000 });
  const receipt = (await dlg.innerText()).match(/KV-[\w-]+/)?.[0];
  await dlg.getByText(/Qoldiq|qarz/i).first().waitFor();
  if (page.url().includes("new=1")) throw new Error("URL still has new=1 after saving");
  await dlg.getByRole("button", { name: "Tayyor" }).click();
  await page.reload(); await settle(page);
  if (await page.locator("[role=dialog]").count()) throw new Error("reload reopened the payment form");
  if (receipt && !(await page.getByText(receipt).count())) throw new Error(`${receipt} missing from history after reload`);
  report.workflows.push(`INFO partial payment: 30 000 so'm Payme, receipt ${receipt}, visible after reload`);
  await context.close();
});

await workflow("admin: Click payment without a transaction number, from the student profile (student preselected)", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/debts`); await settle(page);
  await page.locator("tbody tr").first().getByRole("link").first().click();
  await page.waitForURL(/\/students\/[^/?]+/);
  await settle(page);
  const debtText = await page.locator("main dl").first().innerText();
  await page.getByRole("button", { name: "To'lov qabul qilish" }).first().click();
  const dlg = page.locator("[role=dialog]");
  if (await dlg.getByPlaceholder(/Ism, telefon/).count()) throw new Error("student is not preselected");
  await pickCourse(dlg);
  await dlg.getByRole("textbox", { name: "Summa", exact: true }).fill("50000");
  await dlg.getByRole("radio", { name: "Click" }).click();
  if (await dlg.getByText(/tranzaksiya raqami/i).count()) throw new Error("transaction number asked for Click");
  await shot(page, "flow-profile-payment-click");
  await dlg.getByRole("button", { name: /^Qabul qilish:/ }).click();
  await dlg.getByText("To'lov qabul qilindi").first().waitFor({ timeout: 5000 });
  await dlg.getByRole("button", { name: "Tayyor" }).click();
  await settle(page);
  const after = await page.locator("main dl").first().innerText();
  if (after === debtText) throw new Error("profile balances did not update after the payment");
  await page.getByText("To'lovlar tarixi").first().waitFor();
  await shot(page, "flow-profile-after-payment", null, { full: true });
  await context.close();
});

await workflow("admin: student profile — header facts, actions, no attendance or grades", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/students/s-1`); await settle(page);
  for (const b of ["To'lov qabul qilish", "Kurs qo'shish", "Tahrirlash"]) await page.getByRole("button", { name: b }).first().waitFor();
  for (const t of ["Faol kurslar va guruhlar", "Jami qarz", "Muddati o'tgan", "Keyingi to'lov"]) await page.getByText(t, { exact: true }).first().waitFor();
  for (const t of ["Umumiy", "To'lovlar", "Kurslar tarixi", "Faoliyat"]) await page.getByRole("tab", { name: new RegExp(`^${t}`) }).waitFor();
  for (const t of ["Davomat", "Natijalar"]) if (await page.getByRole("tab", { name: t }).count()) throw new Error(`admin profile shows ${t} tab`);
  if (/baho/i.test(await page.locator("main").innerText())) throw new Error("grades shown to admin");
  await page.getByRole("button", { name: "Boshqa amallar" }).click();
  for (const m of ["Guruhni almashtirish", "O'qishni yakunlash", "Arxivlash"]) await page.getByRole("menuitem", { name: m }).first().waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Faoliyat" }).click();
  await page.getByText("Ro'yxatga olindi").first().waitFor();
  await shot(page, "flow-profile-history");
  await page.getByRole("tab", { name: /Kurslar tarixi/ }).click();
  await shot(page, "flow-profile-courses");
  await context.close();
});

await workflow("admin: attendance is gone from navigation, dashboard, students list, groups and URLs", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  const nav = await page.locator("aside nav").innerText();
  if (/Davomat/.test(nav)) throw new Error("nav shows Davomat");
  if (/Davomat/.test(await page.locator("main").innerText())) throw new Error("dashboard mentions Davomat");
  await page.goto(`${BASE}/students`); await settle(page);
  if (await page.getByRole("columnheader", { name: "Davomat" }).count()) throw new Error("students list has Davomat column");
  await page.goto(`${BASE}/groups/g-a1`); await settle(page);
  if (/Davomat|baho/i.test(await page.locator("main").innerText())) throw new Error("group detail shows attendance/grades");
  await page.goto(`${BASE}/attendance`); await settle(page);
  if (page.url().includes("/attendance")) throw new Error("/attendance is not redirected");
  if (await page.getByText("Bu sahifa sizning rolingiz uchun emas").count()) throw new Error("access-denied screen shown");
  await page.goto(`${BASE}/enrollments`); await settle(page);
  if (!page.url().endsWith("/students")) throw new Error(`/enrollments went to ${page.url()}`);
  if (/Yozilishlar/.test(await page.locator("aside nav").innerText())) throw new Error("nav shows Yozilishlar");
  await context.close();
});

await workflow("every student name opens the same profile (students, debts, payments, groups, reports)", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  for (const p of ["/students", "/debts", "/payments", "/groups/g-a1", "/reports?section=students"]) {
    await page.goto(`${BASE}${p}`); await settle(page);
    const link = page.locator("main tbody a[href^='/students/']").first();
    if (p === "/students") await page.locator("main tbody tr").first().locator("td").first().click();
    else await link.click();
    await page.waitForURL(/\/students\/[^/?]+/, { timeout: 5000 }).catch(() => { throw new Error(`${p}: name did not open the profile`); });
    await page.getByText("Faol kurslar va guruhlar").first().waitFor({ timeout: 5000 });
  }
  await context.close();
});

await workflow("admin: classroom calendar — hover a free period, add a lesson with room prefilled", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/rooms?id=r-103`); await settle(page);
  if (await page.getByRole("button", { name: "+" }).count()) throw new Error("permanent + buttons still in cells");
  const col = page.locator("div[style*='repeating-linear-gradient']").nth(2);
  const box = await col.boundingBox();
  let found = false;
  for (let y = 10; y < box.height - 20 && !found; y += 34) { await page.mouse.move(box.x + box.width / 2, box.y + y); found = (await page.getByText("dars qo'shish", { exact: false }).count()) > 0; }
  if (!found) throw new Error("no contextual add on a free slot");
  await shot(page, "flow-rooms-hover");
  await page.getByRole("button", { name: /bo'sh vaqt, dars qo'shish/ }).first().click();
  await page.getByRole("dialog").getByText("103-xona").first().waitFor({ timeout: 5000 });
  await shot(page, "flow-rooms-new-lesson");
  await context.close();
});
await workflow("teacher: opens on Attendance with only own lessons; mark → save → reopen shows saved marks", async () => {
  const { context, page } = await session("teacher.demo", "phone");
  if (!page.url().endsWith("/attendance")) throw new Error(`teacher landed on ${page.url()}`);
  await settle(page);
  const navText = await page.locator("body").innerText();
  for (const w of ["Baholar", "Uy vazifa", "Materiallar", "Natijalar", "To'lov", "Sozlamalar"]) if (navText.includes(w)) throw new Error(`teacher sees ${w}`);
  await page.getByText("Bugungi darslar").waitFor();
  await shot(page, "flow-teacher-attendance-list", null, { full: true });
  const link = page.locator("main a[href^='/lessons/']").first();
  await link.click();
  await page.getByRole("button", { name: "Hammasi keldi" }).waitFor();
  if (await page.getByText(/baho|uy vazifa|mavzu/i).count()) throw new Error("lesson sheet still has grade/homework/topic");
  if (!(await page.getByText(/Davomat saqlangan\.|Davomat hali kiritilmagan\./).count())) throw new Error("saved / not-entered state is not shown");
  await page.getByRole("button", { name: "Hammasi keldi" }).click();
  const first = page.getByRole("radiogroup").first();
  const label = await first.getAttribute("aria-label");
  await first.getByRole("radio", { name: "Kelmadi" }).click();
  await shot(page, "flow-teacher-lesson");
  await page.getByRole("button", { name: /^(Saqlash|Qayta saqlash)$/ }).click();
  await page.getByText("Davomat saqlandi").first().waitFor({ timeout: 5000 });
  const url = page.url();
  await page.goto(`${BASE}/attendance`); await settle(page);
  await page.goto(url); await settle(page);
  const checked = await page.getByRole("radiogroup", { name: label }).getByRole("radio", { checked: true }).innerText();
  if (checked.trim() !== "Kelmadi") throw new Error(`after reopen the mark is "${checked}"`);
  await shot(page, "flow-teacher-lesson-saved");
  await context.close();
});

await workflow("teacher: a failed save keeps the marks and offers retry", async () => {
  const { context, page } = await session("teacher.demo", "desktop");
  await page.locator("main a[href^='/lessons/']").first().click();
  await page.getByRole("button", { name: "Hammasi keldi" }).waitFor();
  await page.getByRole("button", { name: "Hammasi keldi" }).click();
  const first = page.getByRole("radiogroup").first();
  await first.getByRole("radio", { name: "Kechikdi" }).click();
  // Simulate the server failing once (mock adapter test hook).
  await page.evaluate(() => { window.__mockFailNext = "PUT"; });
  await page.getByRole("button", { name: "Saqlash" }).click();
  await page.getByText("Saqlanmadi.").first().waitFor({ timeout: 5000 });
  if ((await first.getByRole("radio", { checked: true }).innerText()).trim() !== "Kechikdi") throw new Error("marks were lost after a failed save");
  await shot(page, "flow-teacher-save-failed");
  await page.getByRole("button", { name: "Qayta saqlash" }).click();
  await page.getByText("Davomat saqlandi").first().waitFor({ timeout: 5000 });
  await context.close();
});

await workflow("timetable: recurring weekly form (group, weekdays, start, end, room — no dates) with conflict shown", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week`); await settle(page);
  await page.getByRole("button", { name: /Dars qo'shish|Jadvalga qo'shish/ }).first().click();
  const dlg = page.locator("[role=dialog]");
  await dlg.getByRole("button", { name: "Har hafta", pressed: true }).first().waitFor();
  if (await dlg.locator("input[type=date]").count()) throw new Error("recurring form has a date field");
  if (await dlg.getByRole("button", { name: /^(Oldingi|Keyingi|Bugun)/ }).count()) throw new Error("recurring form has week navigation");
  await dlg.getByRole("combobox", { name: "Guruh" }).click();
  await page.getByRole("option").nth(1).click();
  await dlg.getByText("Guruh ustozi").waitFor();
  await dlg.getByText(/Xona, ustoz va guruh bo'sh|Jadval to'qnashuvi/).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-timetable-weekly-form");
  await dlg.getByRole("button", { name: "Bir martalik" }).click();
  await dlg.locator("input[type=date]").waitFor();
  await shot(page, "flow-timetable-once-form");
  await page.keyboard.press("Escape");
  await page.getByText(/Xonalar bandligi/).waitFor();
  await shot(page, "flow-timetable-rooms", null, { full: true });
  await context.close();
});

await workflow("reports: sections, shared filters, branch drill-down, Excel with the same filter", async () => {
  const { context, page } = await session("manager.demo", "desktop");
  await page.goto(`${BASE}/reports`); await settle(page);
  const sections = await page.getByRole("navigation", { name: "Hisobot bo'limlari" }).innerText();
  for (const s of ["Oylik hisobot", "To'lovlar", "Qarzlar", "Xarajatlar"]) if (sections.includes(s)) throw new Error(`manager sees the financial ${s} report`);
  await page.getByRole("button", { name: "Davomat", exact: true }).click(); await settle(page);
  await page.getByText("Filiallar bo'yicha").first().waitFor();
  await page.locator("main table").first().locator("tbody tr").first().click(); await settle(page);
  if (!page.url().includes("branch=")) throw new Error("branch drill-down did not filter");
  await shot(page, "flow-reports-manager-branch", null, { full: true });
  await context.close();
  const d = await session("director.demo", "desktop");
  await d.page.goto(`${BASE}/reports?section=payments&period=last`); await settle(d.page);
  const [download] = await Promise.all([d.page.waitForEvent("download", { timeout: 30000 }), d.page.getByRole("button", { name: "Excel" }).click()]);
  const file = join(OUT, await download.suggestedFilename());
  await download.saveAs(file);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const top = [1, 2, 3].map((i) => String(ws.getRow(i).getCell(1).value ?? ""));
  if (!top[1].startsWith("Davr:") || !top[2].startsWith("Filial:")) throw new Error(`Excel preamble: ${top.join(" | ")}`);
  await d.page.goto(`${BASE}/reports?section=expenses`); await settle(d.page);
  await d.page.getByText("ma'lumot manbasi yo'q").waitFor();
  await shot(d.page, "flow-reports-expenses-missing");
  await d.context.close();
});

await workflow("i18n: switch language on login, inside open forms and dialogs; choice kept across reload, sign-in and sign-out", async () => {
  if (!browser.isConnected()) browser = await launch();
  const context = await browser.newContext({ viewport: SIZES.desktop, timezoneId: "Asia/Tashkent" });
  const page = await context.newPage();
  page.on("pageerror", (e) => report.consoleErrors.push(`i18n PAGEERROR: ${e.message}`));
  const htmlLang = () => page.evaluate(() => document.documentElement.lang);
  await page.goto(`${BASE}/login`);
  await page.getByRole("button", { name: "Kirish", exact: true }).waitFor();
  if ((await htmlLang()) !== "uz") throw new Error("default language is not Uzbek");
  await page.fill("#username", "admin.demo");
  await page.getByRole("button", { name: "Русский" }).click();
  await page.getByRole("button", { name: "Войти", exact: true }).waitFor({ timeout: 3000 });
  if ((await page.inputValue("#username")) !== "admin.demo") throw new Error("typed login lost when switching language");
  if ((await htmlLang()) !== "ru") throw new Error("html lang not updated");
  await shot(page, "flow-i18n-login-ru");
  await page.reload();
  await page.getByRole("button", { name: "Войти", exact: true }).waitFor({ timeout: 5000 });
  await page.fill("#username", "admin.demo"); await page.fill("#password", "demo1234");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await page.waitForSelector("main#main");
  await page.getByRole("link", { name: "Главная" }).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-i18n-dashboard-ru");
  // Inside an open form: typed values stay, labels change at once.
  await page.goto(`${BASE}/students?new=1`); await settle(page);
  const first = page.getByLabel(/^Имя( ?[*])?$/);
  await first.fill("Тест");
  await page.evaluate(() => window.__setLang("uz"));
  await page.getByLabel(/^Ism( ?[*])?$/).waitFor({ timeout: 3000 });
  if ((await page.getByLabel(/^Ism( ?[*])?$/).inputValue()) !== "Тест") throw new Error("form value lost when switching language");
  await shot(page, "flow-i18n-form-switched-uz");
  await page.evaluate(() => window.__setLang("ru"));
  await page.getByLabel(/^Имя( ?[*])?$/).waitFor({ timeout: 3000 });
  await page.keyboard.press("Escape");
  // Inside an open dialog with choices made.
  await page.goto(`${BASE}/timetable?view=week`); await settle(page);
  await page.getByRole("button", { name: "Добавить урок" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Добавить урок" });
  await dlg.getByRole("button", { name: "Разовый" }).click();
  await dlg.getByRole("combobox", { name: "Группа" }).click();
  await page.getByRole("option").first().click();
  await shot(page, "flow-i18n-dialog-ru");
  await page.evaluate(() => window.__setLang("uz"));
  const dlgUz = page.getByRole("dialog", { name: "Dars qo'shish" });
  await dlgUz.waitFor({ timeout: 3000 });
  if ((await dlgUz.getByRole("button", { name: "Bir martalik", pressed: true }).count()) !== 1) throw new Error("dialog choice lost when switching language");
  if (!(await dlgUz.getByRole("combobox", { name: "Guruh" }).innerText()).trim()) throw new Error("chosen group lost");
  await shot(page, "flow-i18n-dialog-switched-uz");
  await page.keyboard.press("Escape");
  // Header switcher, then sign out: the login page keeps the language.
  await page.getByRole("button", { name: "Русский" }).click();
  await page.locator("main").getByText("Расписание", { exact: true }).first().waitFor({ timeout: 3000 });
  await page.getByRole("button", { name: "Меню пользователя" }).click();
  await page.getByRole("menuitem", { name: "Выйти" }).click();
  await page.getByRole("button", { name: "Войти", exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "O'zbekcha" }).click();
  await page.getByRole("button", { name: "Kirish", exact: true }).waitFor({ timeout: 3000 });
  await context.close();
});

/** Next free, regular (Mon–Sat, not today) day column in the visible week. */
async function freeColumn(page) {
  const cols = page.locator("[role=group][aria-label*='Enter']");
  const n = await cols.count();
  return cols.nth(Math.min(n - 1, 5)); // Saturday: fewest lessons in the seed
}
await workflow("timetable mouse: lesson card opens details; click an empty slot → form with weekday + time; weekly and one-time modes", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week`); await settle(page);
  const card = page.locator("button[draggable=true]").first();
  const label = await card.getAttribute("aria-label");
  if (!/xona/i.test(label) || !/\d\d:\d\d–\d\d:\d\d/.test(label)) throw new Error(`card label lacks time/room: ${label}`);
  const box = await card.boundingBox();
  await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6); // a corner, not the text
  await page.getByRole("button", { name: "Vaqtni o'zgartirish" }).first().waitFor();
  await shot(page, "flow-tt-card-details");
  await page.keyboard.press("Escape");
  await page.goto(`${BASE}/timetable?view=week&date=${new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)}`); await settle(page);
  const col = await freeColumn(page);
  const cb = await col.boundingBox();
  await page.mouse.move(cb.x + cb.width / 2, cb.y + 20);
  await page.mouse.click(cb.x + cb.width / 2, cb.y + 20);
  const dlg = page.getByRole("dialog", { name: "Dars qo'shish" });
  await dlg.waitFor();
  if ((await dlg.getByRole("button", { name: "Shanba", pressed: true }).count()) !== 1) throw new Error("weekday not prefilled");
  const start = await dlg.getByLabel("Boshlanish").inputValue();
  if (!/^\d\d:\d\d$/.test(start)) throw new Error("start time not prefilled");
  await dlg.getByRole("combobox", { name: "Guruh" }).click();
  await page.getByRole("option").first().click();
  if ((await dlg.getByLabel("Boshlanish").inputValue()) !== start) throw new Error("choosing a group overwrote the picked time");
  await dlg.getByText(/Xona, ustoz va guruh bo'sh|Jadval to'qnashuvi/).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-tt-add-weekly");
  await dlg.getByRole("button", { name: "Bir martalik" }).click();
  const date = dlg.locator("input[type=date]");
  await date.fill("");
  if (await dlg.getByRole("button", { name: "Saqlash" }).isEnabled()) throw new Error("one-time lesson saves without a date");
  await date.fill(new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10));
  await shot(page, "flow-tt-add-once");
  await dlg.getByRole("button", { name: "Har hafta" }).click();
  await dlg.getByText("Xona, ustoz va guruh bo'sh").first().waitFor({ timeout: 5000 });
  await dlg.getByRole("button", { name: "Saqlash" }).click();
  await page.getByText(/Haftalik dars qo'shildi/).first().waitFor({ timeout: 5000 });
  await context.close();
});

await workflow("timetable keyboard: Tab to a day, ↓ to pick a time, Enter adds; Enter on a lesson opens it; edit this and following weeks", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week&date=${new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)}`); await settle(page);
  const col = await freeColumn(page);
  await col.focus();
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
  const lbl = await col.getAttribute("aria-label");
  await shot(page, "flow-tt-keyboard-slot");
  await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog", { name: "Dars qo'shish" });
  await dlg.waitFor();
  const start = await dlg.getByLabel("Boshlanish").inputValue();
  if (!lbl.includes(start)) throw new Error(`keyboard slot ${lbl} ≠ form start ${start}`);
  await page.keyboard.press("Escape");
  const card = page.locator("button[draggable=true]").first();
  await card.focus(); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Vaqtni o'zgartirish" }).first().focus();
  await page.keyboard.press("Enter");
  const edit = page.getByRole("dialog", { name: "Darsni tahrirlash" });
  await edit.waitFor();
  await edit.getByText("Shu va keyingi haftalar").waitFor();
  await edit.getByLabel("Shu va keyingi haftalar").check();
  const s = edit.getByLabel("Boshlanish"); const e = edit.getByLabel("Tugash");
  const [sh, sm] = (await s.inputValue()).split(":"); const [eh] = (await e.inputValue()).split(":");
  await e.fill(`${String(Number(eh) + 1).padStart(2, "0")}:${sm}`); await s.fill(`${String(Number(sh) + 1).padStart(2, "0")}:${sm}`);
  await edit.getByText(/Xona, ustoz va guruh bo'sh|Jadval to'qnashuvi/).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-tt-edit-following");
  if (await edit.getByText("Jadval to'qnashuvi").count()) {
    const free = edit.getByRole("button", { name: /\(\d+\)$/ }).first();
    if (await free.count()) { await free.click(); await edit.getByText("Xona, ustoz va guruh bo'sh").first().waitFor({ timeout: 5000 }).catch(() => {}); }
  }
  const save = edit.getByRole("button", { name: "Saqlash" });
  if (await save.isEnabled()) { await save.click(); await page.getByText(/dars yangilandi|Dars yangilandi/).first().waitFor({ timeout: 5000 }); }
  else report.workflows.push("INFO keyboard edit: conflicts with no free alternative — save correctly disabled");
  await context.close();
});

await workflow("timetable drag: moving a weekly lesson asks this-only vs following weeks; conflicts are actionable", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week&date=${new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)}`); await settle(page);
  const lesson = page.locator("button[draggable=true]").first();
  const cols = page.locator("[role=group][aria-label*='Enter']");
  await lesson.dragTo(cols.nth(5), { targetPosition: { x: 40, y: 60 } });
  const dlg = page.getByRole("dialog").filter({ hasText: /Darsni ko'chirish|to'qnashuv/ });
  await dlg.waitFor({ timeout: 5000 });
  await dlg.getByText("Faqat shu dars").waitFor();
  await dlg.getByText("Shu va keyingi haftalar").waitFor();
  await shot(page, "flow-tt-move-scope");
  await dlg.getByRole("button", { name: "Ko'chirmaslik" }).click();
  // Actionable conflict in the add form: book the same room and time as an existing lesson.
  const busy = page.locator("button[draggable=true]").first();
  const [, time] = (await busy.getAttribute("aria-label")).match(/(\d\d:\d\d)–/);
  await busy.click();
  await page.getByRole("button", { name: "Vaqtni o'zgartirish" }).first().waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Dars qo'shish" }).first().click();
  const add = page.getByRole("dialog", { name: "Dars qo'shish" });
  await add.getByRole("button", { name: "Bir martalik" }).click();
  await add.getByRole("combobox", { name: "Guruh" }).click();
  await page.getByRole("option").nth(2).click();
  await add.getByLabel("Boshlanish").fill(time);
  await add.getByText(/Xona, ustoz va guruh bo'sh|Jadval to'qnashuvi/).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-tt-conflict-actions");
  await context.close();
});

await workflow("timetable touch (phone): agenda by default; tap a lesson → details → Edit time; tap + to add", async () => {
  const { context, page } = await session("admin.demo", "phone", { touch: true });
  await page.goto(`${BASE}/timetable`); await settle(page);
  if (await page.locator("[role=group][aria-label*='Enter']").count()) throw new Error("phone shows the time grid instead of the agenda");
  await shot(page, "flow-tt-phone-agenda", null, { full: true });
  await page.getByRole("button", { name: "Keyingi kun" }).tap();
  await settle(page);
  const item = page.locator("main button[aria-label$='Tafsilotlar']").first();
  if (!(await item.count())) { await page.getByRole("button", { name: "Keyingi kun" }).tap(); await settle(page); }
  await page.locator("main button[aria-label$='Tafsilotlar']").first().tap();
  const edit = page.getByRole("button", { name: "Vaqtni o'zgartirish" }).first();
  await edit.waitFor();
  await shot(page, "flow-tt-phone-details");
  await edit.tap();
  await page.getByRole("dialog", { name: "Darsni tahrirlash" }).waitFor();
  await shot(page, "flow-tt-phone-edit");
  await page.getByRole("dialog", { name: "Darsni tahrirlash" }).getByRole("button", { name: "Yopish", exact: true }).last().tap();
  await page.getByRole("dialog", { name: "Darsni tahrirlash" }).waitFor({ state: "detached" });
  await page.waitForTimeout(400); await shot(page, "flow-tt-phone-after-edit-close");
  if ((await page.getByRole("button", { name: "Panelni yopish" }).count()) !== 1) throw new Error(`details sheet close buttons: ${await page.getByRole("button", { name: "Panelni yopish" }).count()} panel, ${await page.getByRole("button", { name: "Close" }).count()} built-in`);
  await page.getByRole("button", { name: "Panelni yopish" }).tap();
  await page.locator("[role=dialog]").first().waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Dars qo'shish", exact: true }).tap({ timeout: 5000 });
  await page.getByRole("dialog", { name: "Dars qo'shish" }).waitFor();
  await context.close();
});

await workflow("timetable: select, drag-and-drop move with feedback", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week`);
  const lesson = page.locator("button[draggable=true][aria-label*='English A1 (2)']").first();
  await lesson.click();
  await page.getByRole("button", { name: "Ko'chirish" }).first().waitFor();
  await shot(page, "flow-timetable-panel");
  const cols = page.locator("div[style*='repeating-linear-gradient']");
  await lesson.dragTo(cols.nth(4), { targetPosition: { x: 40, y: 140 } });
  await page.waitForTimeout(700);
  const feedback = (await page.getByText("Dars ko'chirildi").count()) + (await page.getByText("Bu vaqtda to'qnashuv bor").count()) + (await page.getByText("Darsni ko'chirish").count()) + (await page.getByText("Saqlanmadi").count());
  await shot(page, "flow-timetable-after-drop");
  if (!feedback) throw new Error("no feedback after drop");
  await context.close();
});

await workflow("director: create a course with a price", async () => {
  const { context, page } = await session("director.demo", "desktop");
  await page.goto(`${BASE}/courses?new=1`);
  await page.getByRole("button", { name: "Kursni yaratish" }).click();
  await page.getByText("Kurs nomini kiriting").waitFor();
  await page.getByText("Oylik narxni kiriting").waitFor();
  await shot(page, "flow-course-validation");
  await page.locator("[role=dialog]").getByLabel("Kurs nomi").fill("Nemis tili A1");
  await page.locator("[role=dialog]").getByLabel("Oylik narx").fill("480000");
  await page.getByRole("button", { name: "Kursni yaratish" }).click();
  await page.getByText("Kurs yaratildi").first().waitFor({ timeout: 5000 });
  await context.close();
});

/** Open a downloaded workbook with exceljs: 6 sheets, receipt counted once, allocations add up, scope respected. */
async function checkWorkbook(file, branchName) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const names = wb.worksheets.map((w) => w.name);
  if (names.length !== 6 || !names.every((n, i) => n.startsWith(`0${i + 1}`))) throw new Error(`sheets: ${names.join(", ")}`);
  const table = (ws) => { // header row = the row whose first cell is a column title followed by data rows
    let h = 0; ws.eachRow((r, i) => { if (!h && r.values.filter(Boolean).length > 3 && i > 2) h = i; });
    const head = ws.getRow(h).values; const rows = [];
    for (let i = h + 1; i <= ws.rowCount; i++) { const v = ws.getRow(i).values; if (!v.filter((x) => x !== null && x !== undefined && x !== "").length) continue; const o = {}; head.forEach((k, j) => { if (k) o[k] = v[j] && typeof v[j] === "object" && "result" in v[j] ? v[j].result : v[j]; }); rows.push(o); }
    return { head: head.filter(Boolean), rows };
  };
  const pays = table(wb.getWorksheet(names[2]));
  for (const col of ["To'lov sanasi", "Kvitansiya", "Filial", "O'quvchi ID", "F.I.Sh.", "Kurs / taqsimot", "Hisob oyi", "Summa", "To'lov usuli", "Qabul qilgan"]) if (!pays.head.includes(col)) throw new Error(`03 missing column ${col}: ${pays.head.join("|")}`);
  const data = pays.rows.filter((r) => typeof r["Kvitansiya"] === "string" && r["Kvitansiya"].startsWith("KV"));
  const byReceipt = new Map(); for (const r of data) { const k = r["Kvitansiya"]; const e = byReceipt.get(k) ?? { parts: 0, sum: 0, totals: [] }; e.parts += 1; e.sum += Number(r["Summa"]) || 0; if (r["Kvitansiya summasi"] != null && r["Kvitansiya summasi"] !== "") e.totals.push(Number(r["Kvitansiya summasi"])); byReceipt.set(k, e); }
  let split = 0;
  for (const [k, e] of byReceipt) { if (e.totals.length !== 1) throw new Error(`${k}: receipt total shown ${e.totals.length} times`); if (Math.abs(e.totals[0]) !== Math.abs(e.sum) && e.totals[0] !== e.sum) throw new Error(`${k}: allocations ${e.sum} ≠ receipt ${e.totals[0]}`); if (e.parts > 1) split += 1; }
  if (branchName && data.some((r) => r["Filial"] !== branchName)) throw new Error(`03 has rows outside ${branchName}`);
  const exp = wb.getWorksheet(names[5]);
  const expText = JSON.stringify(exp.getSheetValues());
  if (!/Manba yo'q/.test(expText)) throw new Error("06 does not say the expenses have no source");
  return { names, receipts: byReceipt.size, split, rows: data.length };
}

await workflow("director: monthly report in Hisobotlar — details, refresh, Excel (6 sheets) checked with exceljs", async () => {
  const { context, page } = await session("director.demo", "desktop");
  await page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Hisobotlar", exact: true }).click();
  await settle(page);
  await page.getByRole("button", { name: "Excel yuklab olish" }).waitFor();
  await page.getByText(/Tekshiruvlar/).first().click();
  await shot(page, "flow-accounting-report", null, { full: true });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  const file = join(OUT, await download.suggestedFilename());
  await download.saveAs(file);
  const r = await checkWorkbook(file, null);
  report.workflows.push(`INFO excel (director, all branches): ${r.names.join(" | ")} · ${r.receipts} receipts, ${r.split} split, ${r.rows} allocation rows`);
  await context.close();
});

await workflow("admin: split receipt over two courses → Excel shows allocations, receipt once, own branch only", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  // Register TEST student into two courses, then one payment spread over both.
  await page.goto(`${BASE}/students?new=1`);
  const dlg = page.locator("[role=dialog]");
  await dlg.getByLabel(/^Ism/).fill("Ikkikurs");
  await dlg.getByLabel(/^Familiya/).fill("TEST Bo'lingan");
  await dlg.getByLabel("Telefon raqami").fill(`+998 93 ${String(Date.now()).slice(-7, -4)} ${String(Date.now()).slice(-4, -2)} ${String(Date.now()).slice(-2)}`);
  const courses = dlg.getByRole("radio", { name: /Ingliz tili|Speaking|IELTS|Matematika/ });
  await courses.first().click();
  await dlg.locator("tbody input[type=checkbox]:not([disabled])").first().check();
  await dlg.getByRole("button", { name: "Ro'yxatga olish" }).click();
  await page.getByText("ro'yxatga olindi").first().waitFor({ timeout: 8000 });
  await dlg.getByRole("button", { name: /Profilni ochish|O'quvchi profili/ }).first().click();
  await page.waitForURL(/\/students\/[^/?]+/); await settle(page);
  const profile = page.url();
  await page.getByRole("button", { name: "Kurs qo'shish" }).first().click();
  const add = page.locator("[role=dialog]");
  await add.getByRole("radio", { name: /IELTS|Speaking|Kids/ }).first().click();
  await shot(page, "flow-split-add-course");
  await add.getByRole("button", { name: "Yozish", exact: true }).click();
  await page.waitForTimeout(800);
  await page.reload(); await settle(page);
  const enrolments = await page.getByText("Faol kurslar va guruhlar").first().locator("xpath=..").innerText();
  await shot(page, "flow-split-two-courses", null, { full: true });
  await page.getByRole("button", { name: "To'lov qabul qilish" }).first().click();
  const pay = page.locator("[role=dialog]");
  const group = pay.getByRole("radiogroup", { name: "Qaysi kurs uchun" });
  if (!(await group.count())) throw new Error(`second course missing; profile shows: ${enrolments.slice(0, 200)}`);
  await group.getByRole("radio").last().click(); // all courses
  await pay.getByRole("button", { name: /Qarz summasini qo'yish/ }).click();
  const full = Number((await pay.getByRole("textbox", { name: "Summa", exact: true }).inputValue()).replace(/\D/g, ""));
  await pay.getByRole("textbox", { name: "Summa", exact: true }).fill(String(full - 10000));
  await pay.getByRole("radio", { name: "Naqd pul" }).click();
  await shot(page, "flow-split-allocation-preview");
  await pay.getByRole("button", { name: /^Qabul qilish:/ }).click();
  await pay.getByText("To'lov qabul qilindi").first().waitFor({ timeout: 5000 });
  const receipt = (await pay.innerText()).match(/KV-[\w-]+/)?.[0];
  await pay.getByRole("button", { name: "Tayyor" }).click();
  await page.goto(profile); await settle(page);
  const debtLine = await page.locator("main dl").first().innerText();
  if (!/10 000/.test(debtLine)) report.workflows.push(`INFO split: profile summary after payment: ${debtLine.replace(/\s+/g, " ").slice(0, 160)}`);
  await page.goto(`${BASE}/reports?section=accounting&month=${new Date().toISOString().slice(0, 7)}`); await settle(page);
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  const file = join(OUT, `admin-${await download.suggestedFilename()}`);
  await download.saveAs(file);
  const r = await checkWorkbook(file, "Chilonzor");
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const rows = []; wb.worksheets[2].eachRow((row) => { if (row.values.includes(receipt)) rows.push(row.values); });
  if (rows.length < 2) throw new Error(`${receipt}: ${rows.length} allocation row(s), expected 2`);
  report.workflows.push(`INFO split receipt ${receipt}: ${full - 10000} so'm over ${rows.length} rows; admin workbook only Chilonzor (${r.rows} rows)`);
  await context.close();
});

await workflow("attendance history: every row opens its record (click on any cell, keyboard Enter)", async () => {
  const { context, page } = await session("student.demo", "phone");
  await page.goto(`${BASE}/my/attendance`); await settle(page);
  const rows = page.locator("main tbody tr");
  if ((await rows.first().getAttribute("tabindex")) !== "0") throw new Error("row is not focusable");
  const cursor = await rows.first().evaluate((el) => getComputedStyle(el).cursor);
  if (cursor !== "pointer") throw new Error(`row cursor is ${cursor}`);
  const date = (await rows.nth(1).locator("td").first().innerText()).trim();
  await rows.nth(1).locator("td").nth(2).click(); // the topic cell
  const dlg = page.getByRole("dialog", { name: "Davomat yozuvi" });
  await dlg.waitFor();
  for (const t of ["Sana", "Kurs", "Dars mavzusi", "Holat"]) await dlg.getByText(t, { exact: true }).waitFor();
  if (!(await dlg.innerText()).includes(date)) throw new Error("modal shows another record");
  await shot(page, "flow-attendance-history-modal");
  await dlg.getByRole("button", { name: "Yopish" }).last().click();
  await rows.first().focus();
  await shot(page, "flow-attendance-history-focus");
  await page.keyboard.press("Enter");
  await dlg.waitFor();
  await page.keyboard.press("Escape");
  await context.close();
  const d = await session("director.demo", "desktop");
  await d.page.goto(`${BASE}/students/s-1`); await settle(d.page);
  await d.page.getByRole("tab", { name: "Davomat" }).click();
  await d.page.locator("main tbody tr").first().locator("td").last().click(); // the status badge cell
  await d.page.getByRole("dialog", { name: "Davomat yozuvi" }).waitFor();
  await d.context.close();
});

await workflow("student: sees own debt, deadline and receipts on a phone", async () => {
  const { context, page } = await session("student.demo", "phone");
  await page.goto(`${BASE}/my/payments`); await settle(page);
  await page.getByText("To'lanishi kerak").waitFor();
  await page.getByRole("button", { name: "Boshqa bo'limlar va profil" }).click();
  await page.getByRole("link", { name: "Kurslarim" }).waitFor();
  await page.keyboard.press("Escape");
  await context.close();
});

// ---- 2b. measured operational tasks (interactions + time) -----------------------------------
await workflow("admin2 (Yunusobod): cannot find, open or export a Chilonzor student; switching accounts opens the new landing page", async () => {
  const { context, page } = await session("admin2.demo", "desktop");
  await page.goto(`${BASE}/students/s-1`); await settle(page); // s-1 is in Chilonzor
  if (page.url().includes("/students/s-1")) throw new Error("Chilonzor profile URL stayed open");
  if (await page.getByText("Saidov").count() && await page.getByText("Faol kurslar va guruhlar").count()) throw new Error("Chilonzor profile content shown");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Ism, telefon, ID yoki guruh…").fill("KE-");
  await page.waitForTimeout(600);
  const hits = await page.locator("[cmdk-item]").allInnerTexts();
  if (hits.some((h) => /Chilonzor/.test(h))) throw new Error(`search shows Chilonzor: ${hits.join(" / ")}`);
  await page.keyboard.press("Escape");
  await page.goto(`${BASE}/reports?section=accounting&month=${new Date().toISOString().slice(0, 7)}`); await settle(page);
  if (await page.getByRole("combobox", { name: "Filial" }).count()) throw new Error("admin sees a branch filter on the monthly report");
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  const file = join(OUT, `admin2-${await download.suggestedFilename()}`);
  await download.saveAs(file);
  const r = await checkWorkbook(file, "Yunusobod");
  report.workflows.push(`INFO admin2 workbook: ${r.rows} payment rows, all Yunusobod`);
  // Switch accounts: sign out from a deep page, sign in as the director → director's landing page.
  await page.goto(`${BASE}/payments`); await settle(page);
  await page.getByRole("button", { name: "Foydalanuvchi menyusi" }).click();
  await page.getByRole("menuitem", { name: "Chiqish" }).click();
  await page.locator("#username").waitFor();
  await page.fill("#username", "teacher.demo"); await page.fill("#password", "demo1234");
  await page.getByRole("button", { name: LOGIN_BUTTON, exact: true }).click();
  await page.waitForSelector("main#main");
  await page.waitForTimeout(300);
  if (!page.url().endsWith("/attendance")) throw new Error(`teacher after switch landed on ${page.url()}`);
  await context.close();
});

await workflow("teacher: tabs (lessons, week, groups, history); group summary; no finance", async () => {
  const { context, page } = await session("teacher.demo", "desktop");
  const nav = await page.locator("aside nav").innerText();
  const links = (await page.locator("aside nav a").allInnerTexts()).filter((t) => !/Kingdom|Profil va parol/.test(t)); // brand and the account link are not menu items
  if (links.length !== 1 || !links[0].includes("Davomat")) throw new Error(`teacher nav: ${links.join(" / ")}`);
  await page.getByRole("button", { name: "Jadval", exact: true }).click(); await settle(page);
  await page.getByText(/· \d{2}:\d{2}–\d{2}:\d{2}|\d{2}:\d{2}–\d{2}:\d{2}/).first().waitFor();
  await page.getByRole("button", { name: "Guruhlarim", exact: true }).click(); await settle(page);
  await page.locator("main section button[aria-expanded]").first().click();
  await page.getByText(/Davomat saqlangan darslar/).first().waitFor();
  await shot(page, "flow-teacher-group-summary");
  await page.getByRole("button", { name: "Tarix", exact: true }).click(); await settle(page);
  await page.getByText(/Saqlangan: \d+/).first().waitFor();
  for (const p of ["/payments", "/students", "/settings", "/timetable"]) { await page.goto(`${BASE}${p}`); await settle(page); if (!page.url().endsWith("/attendance")) throw new Error(`${p} → ${page.url()}`); }
  await context.close();
});

await workflow("student: only own data; another student's URL redirects", async () => {
  const { context, page } = await session("student.demo", "phone");
  const nav = await page.locator("body").innerText();
  for (const w of ["Bosh sahifa", "Jadval", "To'lovlar", "Davomat", "Kurslarim"]) if (!nav.includes(w)) throw new Error(`student menu misses ${w}`);
  for (const p of ["/students/s-2", "/students", "/payments", "/reports"]) { await page.goto(`${BASE}${p}`); await settle(page); if (!page.url().endsWith("/dashboard")) throw new Error(`${p} → ${page.url()}`); }
  await page.goto(`${BASE}/my/payments`); await settle(page);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sideways > 0) throw new Error(`my payments scroll sideways ${sideways}px`);
  await context.close();
});

await workflow("teachers: no weekly load column; profile read view with schedule by weekday; phone without sideways scroll", async () => {
  for (const size of ["desktop", "phone"]) {
    const { context, page } = await session("director.demo", size);
    await page.goto(`${BASE}/teachers`); await settle(page);
    if (await page.getByText(/Haftalik yuklama|\d+\/\d+ soat/).count()) throw new Error("weekly load still shown");
    await page.locator("main tbody tr, main li").first().locator("button").first().click();
    const dlg = page.locator("[role=dialog]");
    await dlg.getByText("Dars jadvali (shu hafta)").waitFor();
    await dlg.getByRole("button", { name: "Tahrirlash" }).waitFor();
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (sideways > 0) throw new Error(`${size}: sideways scroll ${sideways}px`);
    await shot(page, `flow-teacher-profile-${size}`, null, { full: true });
    await dlg.getByRole("button", { name: "Tahrirlash" }).click();
    for (const b of ["Saqlash", "Bekor qilish"]) { const box = await dlg.getByRole("button", { name: new RegExp(`^${b}`) }).last().boundingBox(); if (!box || box.y + box.height > SIZES[size].height) throw new Error(`${size}: ${b} off-screen`); }
    await context.close();
  }
});

await workflow("timetable: series move across a holiday saves, the holiday date is closed; no holiday banner", async () => {
  // The manager edits the timetable; only the director may add a holiday (same browser context = same data).
  const { context, page } = await session("manager.demo", "desktop");
  const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
  const toIso = (label) => { const m = label.match(/(\d+)-(\p{L}+)/u); const now = new Date(); let y = now.getFullYear(); const mi = MON.indexOf(m[2].toLowerCase()); if (mi < now.getMonth() - 1) y += 1; return `${y}-${String(mi + 1).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`; };
  const week = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  await page.goto(`${BASE}/timetable?view=week&date=${week}`); await settle(page);
  const cols = page.locator("[role=group][aria-label*='Enter']");
  const n = await cols.count();
  let done = false;
  for (let i = 0; i < n - 1 && !done; i++) {
    const card = cols.nth(i).locator("button[draggable=true]").first();
    if (!(await card.count())) continue;
    const target = (await cols.nth(i + 1).getAttribute("aria-label"));
    const targetIso = toIso(target);
    const holiday = new Date(`${targetIso}T00:00:00`); holiday.setDate(holiday.getDate() + 7);
    const hIso = `${holiday.getFullYear()}-${String(holiday.getMonth() + 1).padStart(2, "0")}-${String(holiday.getDate()).padStart(2, "0")}`;
    // Holiday one week after the target day (all branches).
    await switchUser(page, "director.demo");
    await page.goto(`${BASE}/settings/calendar`); await settle(page);
    await page.getByRole("button", { name: "Bayram qo'shish" }).click();
    const h = page.locator("[role=dialog]");
    await h.getByLabel("Sana").fill(hIso); await h.getByLabel("Nomi").fill("TEST bayram");
    await h.getByRole("button", { name: /Qo'shish|Saqlash/ }).last().click();
    await page.waitForTimeout(600);
    await switchUser(page, "manager.demo");
    await page.goto(`${BASE}/timetable?view=week&date=${week}`); await settle(page);
    const c2 = page.locator("[role=group][aria-label*='Enter']");
    await c2.nth(i).locator("button[draggable=true]").first().dragTo(c2.nth(i + 1), { targetPosition: { x: 40, y: 60 } });
    const dlg = page.getByRole("dialog").filter({ hasText: /Darsni ko'chirish|to'qnashuv/ });
    await dlg.waitFor({ timeout: 5000 });
    if (await dlg.getByText(/Bu kun bayram/).count()) throw new Error("holiday banner still shown");
    await dlg.getByText("Shu va keyingi haftalar").click();
    await page.waitForTimeout(700);
    const save = dlg.getByRole("button", { name: "Ko'chirish", exact: true });
    if (await save.isDisabled()) {
      const text = (await dlg.innerText()).replace(/\s+/g, " ");
      if (!/\d{2}:\d{2}/.test(text)) throw new Error(`conflict without date/time: ${text.slice(0, 200)}`);
      report.workflows.push(`INFO real conflict reported (column ${i}): ${text.slice(0, 160)}`);
      await shot(page, `flow-tt-holiday-conflict-${i}`);
      await dlg.getByRole("button", { name: "Ko'chirmaslik" }).click();
      continue;
    }
    await shot(page, "flow-tt-holiday-move");
    await save.click();
    await page.getByText(/bayram — o'sha kuni dars o'tmaydi/).first().waitFor({ timeout: 5000 });
    report.workflows.push(`INFO holiday move (director adds holiday, manager moves): lesson moved to ${targetIso} for following weeks; holiday ${hIso} closed`);
    done = true;
  }
  if (!done) throw new Error("no column could be moved without a real conflict");
  await context.close();
});

await workflow("director: sees payments, debts and timetable of every branch; cannot take payments or edit lessons", async () => {
  const { context, page } = await session("director.demo", "desktop");
  if (await page.getByRole("button", { name: /To'lov qabul qilish/ }).count()) throw new Error("dashboard offers To'lov qabul qilish");
  await page.goto(`${BASE}/payments`); await settle(page);
  const branchesShown = new Set((await page.locator("main tbody tr").allInnerTexts()).map((t) => (t.match(/Chilonzor|Yunusobod|Samarqand/) || [""])[0]).filter(Boolean));
  if (branchesShown.size < 2) throw new Error(`payments show branches: ${[...branchesShown].join(",")}`);
  if (await page.getByRole("button", { name: /To'lov qabul qilish/ }).count()) throw new Error("payments page offers To'lov qabul qilish");
  await page.goto(`${BASE}/payments?new=1`); await settle(page);
  if (await page.locator("[role=dialog]").count()) throw new Error("payment form opened via ?new=1");
  await page.goto(`${BASE}/debts`); await settle(page);
  if (await page.locator("tbody tr").first().getByRole("button", { name: "To'lov" }).count()) throw new Error("debt row has To'lov");
  await page.goto(`${BASE}/students/s-1?tab=money`); await settle(page);
  if (await page.getByRole("button", { name: /To'lov qabul qilish/ }).count()) throw new Error("profile offers To'lov qabul qilish");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Ism, telefon, ID yoki guruh…").fill("To'lov");
  await page.waitForTimeout(300);
  if ((await page.locator("[cmdk-item]").allInnerTexts()).some((t) => /To'lov qabul qilish/.test(t))) throw new Error("Ctrl+K offers To'lov qabul qilish");
  await page.keyboard.press("Escape");
  await page.goto(`${BASE}/timetable?view=week`); await settle(page);
  if (await page.locator("button[draggable=true]").count()) throw new Error("lesson cards are draggable for the director");
  for (const l of ["Filial", "Ustoz", "Guruh"]) if (!(await page.getByRole("combobox", { name: l }).count())) throw new Error(`timetable filter ${l} missing`);
  const card = page.locator("main button[aria-label$='Tafsilotlar']").first();
  await card.click();
  await page.getByText(/Xona|xona/).first().waitFor();
  for (const b of ["Vaqtni o'zgartirish", "Darsni bekor qilish", "Dars qo'shish"]) if (await page.getByRole("button", { name: b }).count()) throw new Error(`director sees ${b}`);
  await shot(page, "flow-director-timetable-readonly");
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Filial" }).click(); await page.getByRole("option", { name: "Yunusobod" }).click(); await settle(page);
  if (!page.url().includes("branch=")) throw new Error("branch filter did not apply");
  await page.goto(`${BASE}/groups`); await settle(page);
  if (await page.getByRole("button", { name: "Yangi guruh" }).count()) throw new Error("director can create groups (and their lessons)");
  report.workflows.push(`INFO director payments branches: ${[...branchesShown].join(", ")}`);
  await context.close();
});

await workflow("manager: creates a one-time lesson in the timetable", async () => {
  const { context, page } = await session("manager.demo", "desktop");
  await page.goto(`${BASE}/timetable?view=week&date=${new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10)}`); await settle(page);
  await shot(page, "flow-manager-timetable");
  await page.getByRole("button", { name: "Dars qo'shish" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Dars qo'shish" });
  await dlg.waitFor();
  await dlg.getByRole("combobox", { name: "Guruh" }).click();
  await page.getByRole("option").first().click();
  await dlg.getByRole("button", { name: "Bir martalik" }).click();
  await dlg.locator("input[type=date]").fill(new Date(Date.now() + 23 * 864e5).toISOString().slice(0, 10));
  await dlg.getByText(/Xona, ustoz va guruh bo'sh|Jadval to'qnashuvi/).first().waitFor({ timeout: 5000 });
  const save = dlg.getByRole("button", { name: "Saqlash" });
  if (!(await save.isEnabled())) throw new Error("save disabled (conflict) for the manager's new lesson");
  await save.click();
  await page.getByText(/dars qo'shildi|Dars qo'shildi/).first().waitFor({ timeout: 5000 });
  await shot(page, "flow-manager-lesson-created");
  await context.close();
});

/** Read the four totals of the monthly report (as numbers; null = no source). */
async function reportTotals(page) {
  const out = {};
  for (const [k, label] of [["charges", "Hisoblangan"], ["payments", "Tushum"], ["expenses", "Xarajatlar"], ["debts", "Oy yakunidagi qarz"]]) {
    const card = page.getByRole("link", { name: `${label}: tafsilotlarni ochish` });
    await card.waitFor();
    await page.waitForFunction((el) => !el.querySelector(".animate-pulse"), await card.elementHandle(), { timeout: 10000 });
    const t = await card.innerText();
    out[k] = /Manba yo'q/.test(t) ? null : Number(t.split("\n").slice(1).join("").replace(/[^\d-]/g, ""));
  }
  return out;
}

for (const size of ["desktop", "phone"]) await workflow(`reports (${size}): month and branch change the totals; Excel matches the scope; debt card → list → profile → back`, async () => {
  const { context, page } = await session("director.demo", size);
  await page.goto(`${BASE}/reports`); await settle(page);
  const a = await reportTotals(page);
  if (a.expenses !== null) throw new Error("expenses card invents a number");
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sideways > 0) throw new Error(`sideways scroll ${sideways}px`);
  const xls = await page.getByRole("button", { name: "Excel yuklab olish" }).boundingBox();
  if (!xls || xls.y > SIZES[size].height || xls.x + xls.width > SIZES[size].width) throw new Error("Excel button not reachable without scrolling");
  await shot(page, `flow-report-${size}-all`, null, { full: true });
  // month
  const months = page.getByRole("combobox", { name: "Oy" });
  await months.click(); await page.getByRole("option").nth(2).click(); await settle(page);
  const b = await reportTotals(page);
  if (JSON.stringify(a) === JSON.stringify(b)) throw new Error("changing the month did not change the totals");
  // branch
  await page.getByRole("combobox", { name: "Filial" }).click(); await page.getByRole("option", { name: "Chilonzor" }).click(); await settle(page);
  const c = await reportTotals(page);
  if (JSON.stringify(b) === JSON.stringify(c)) throw new Error("changing the branch did not change the totals");
  if (!(await page.getByText("Chilonzor filiali").first().count())) throw new Error("selected branch is not stated");
  await shot(page, `flow-report-${size}-chilonzor`, null, { full: true });
  // Excel = same scope and the same numbers as the cards
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  const file = join(OUT, `${size}-${await download.suggestedFilename()}`);
  await download.saveAs(file);
  const w = await checkWorkbook(file, "Chilonzor");
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  let header = 0; const sh = wb.worksheets[0]; sh.eachRow((r, i) => { if (!header && r.values.includes("Filial")) header = i; });
  const cols = sh.getRow(header).values; const row = sh.getRow(header + 1).values;
  const col = (name) => { const v = row[cols.indexOf(name)]; return Number(v && typeof v === "object" && "result" in v ? v.result : v); };
  if (row[cols.indexOf("Filial")] !== "Chilonzor") throw new Error(`01 first row branch: ${row[cols.indexOf("Filial")]}`);
  if (col("Hisoblangan (chegirmadan keyin)") !== c.charges) throw new Error(`01 charged ${col("Hisoblangan (chegirmadan keyin)")} ≠ card ${c.charges}`);
  if (col("Qabul qilingan") - col("Qaytarilgan") !== c.payments) throw new Error(`01 received−refunds ≠ card ${c.payments}`);
  if (col("Oy oxiridagi qarz") !== c.debts) throw new Error(`01 debt ${col("Oy oxiridagi qarz")} ≠ card ${c.debts}`);
  report.workflows.push(`INFO report ${size}: all branches ${JSON.stringify(a)} → other month ${JSON.stringify(b)} → Chilonzor ${JSON.stringify(c)}; workbook ${w.names.length} sheets, ${w.rows} payment rows, all Chilonzor`);
  // debt card → filtered list → profile → back
  await page.getByRole("link", { name: "Oy yakunidagi qarz: tafsilotlarni ochish" }).click(); await settle(page);
  if (!/detail=debts/.test(page.url()) || !/branch=b-chi/.test(page.url())) throw new Error(`debt list URL: ${page.url()}`);
  const listUrl = page.url();
  const total = Number((await page.locator("main header p.num").innerText()).replace(/[^\d-]/g, ""));
  if (total !== c.debts) throw new Error(`debt list total ${total} ≠ card ${c.debts}`);
  const shownSum = Number(((await page.getByText(/^Jami:/).first().innerText()) || "").replace(/[^\d-]/g, ""));
  if (shownSum !== c.debts) throw new Error(`rows add up to ${shownSum}, card says ${c.debts}`);
  const rows = page.locator("main tbody tr");
  const n = await rows.count();
  // Scroll to the end of the list (if it scrolls) and open the last row: back must return to this spot.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const target = rows.nth(n - 1);
  const yBefore = await page.evaluate(() => window.scrollY);
  await shot(page, `flow-report-${size}-debt-list`);
  await target.locator("a[href^='/students/']").first().click();
  await page.waitForURL(/\/students\/[^/?]+\?tab=money/);
  await page.getByText("Faol kurslar va guruhlar").first().waitFor();
  await page.goBack(); await settle(page);
  if (page.url() !== listUrl) throw new Error(`back went to ${page.url()}`);
  await page.waitForTimeout(600);
  const yAfter = await page.evaluate(() => window.scrollY);
  if (Math.abs(yAfter - yBefore) > 40) throw new Error(`scroll not restored: ${yBefore} → ${yAfter}`);
  report.workflows.push(`INFO ${size}: debt list ${n} rows = ${c.debts}; back restored ${listUrl.replace(BASE, "")} at y=${yAfter} (was ${yBefore})`);
  // A longer list: Tushum (payments of the month) — scroll down, open a student, come back to the same spot.
  await page.goto(listUrl.replace("detail=debts", "detail=payments")); await settle(page);
  const pRows = page.locator("main tbody tr");
  await pRows.first().waitFor();
  const shown = Number(((await page.getByText(/^Jami:/).first().innerText()) || "").replace(/[^\d-]/g, ""));
  if (shown !== c.payments) throw new Error(`payment rows add up to ${shown}, card says ${c.payments}`);
  await page.evaluate(() => window.scrollTo(0, Math.round(document.documentElement.scrollHeight * 0.6)));
  await page.waitForTimeout(300);
  const y1 = await page.evaluate(() => window.scrollY);
  const visible = pRows.filter({ has: page.locator("a[href^='/students/']") });
  let opened = false;
  for (let i = 0; i < await visible.count() && !opened; i++) { const box = await visible.nth(i).boundingBox(); if (box && box.y > 80 && box.y < SIZES[size].height - 40) { await visible.nth(i).locator("a[href^='/students/']").first().click(); opened = true; } }
  if (!opened) throw new Error("no visible payment row to open");
  await page.waitForURL(/\/students\/[^/?]+\?tab=money/);
  await page.getByText("Faol kurslar va guruhlar").first().waitFor();
  await page.goBack(); await settle(page); await page.waitForTimeout(600);
  const y2 = await page.evaluate(() => window.scrollY);
  if (y1 < 100 || Math.abs(y2 - y1) > 40) throw new Error(`payments list scroll: ${y1} → ${y2}`);
  report.workflows.push(`INFO ${size}: Tushum list (${await pRows.count()} rows on page, sum = card) back → y=${y2} (was ${y1})`);
  await context.close();
});

await workflow("dashboard tiles and rows open their lists (director)", async () => {
  const { context, page } = await session("director.demo", "desktop");
  for (const [label, expect] of [[/^Tushum/, /\/payments\?period=month/], [/^Qarz/, /\/debts\?filter=all/], [/^Faol o'quvchilar/, /\/students/]]) {
    await page.goto(`${BASE}/dashboard`); await settle(page);
    await page.locator("main a").filter({ hasText: label }).first().click(); await settle(page);
    if (!expect.test(page.url())) throw new Error(`${label} → ${page.url()}`);
  }
  await page.goto(`${BASE}/debts?filter=all`); await settle(page);
  await page.locator("main tbody tr").first().locator("td").nth(2).click();
  await page.waitForURL(/\/students\/[^/?]+\?tab=money/);
  await context.close();
});

await workflow("materials removed: not in the UI or search; old links redirect; Kurslarim opens with group and schedule", async () => {
  const noMaterials = async (page, where) => { const t = await page.locator("body").innerText(); if (/material/i.test(t)) throw new Error(`${where} mentions materials`); };
  // Student (phone): Kurslarim works; old links land there.
  const st = await session("student.demo", "phone");
  await st.page.goto(`${BASE}/my/courses`); await settle(st.page);
  await st.page.getByRole("heading", { name: "Kurslarim" }).waitFor();
  await st.page.getByText(/· Ustoz:/).first().waitFor();
  await st.page.getByRole("link", { name: /Dars jadvali/ }).first().waitFor();
  await noMaterials(st.page, "Kurslarim");
  await shot(st.page, "flow-materials-student-courses", null, { full: true });
  for (const p of ["/materials", "/my/materials", "/courses/c-eng/materials"]) {
    await st.page.goto(`${BASE}${p}`); await settle(st.page);
    if (new URL(st.page.url()).pathname !== "/my/courses") throw new Error(`student ${p} → ${st.page.url()}`);
  }
  // The menu (bottom bar + "Yana") has no materials entry.
  const yana = st.page.getByRole("button", { name: /Yana/ });
  if (await yana.count()) { await yana.first().click(); await st.page.waitForTimeout(300); await noMaterials(st.page, "student menu"); await st.page.keyboard.press("Escape"); }
  await st.context.close();
  // Director (desktop): course drawer, Ctrl+K, redirects to the landing page.
  const d = await session("director.demo", "desktop");
  await d.page.goto(`${BASE}/courses`); await settle(d.page);
  await noMaterials(d.page, "courses list");
  await d.page.locator("tbody tr").first().click(); await d.page.waitForTimeout(400);
  await noMaterials(d.page, "course drawer");
  await d.page.keyboard.press("Escape");
  await d.page.keyboard.press("Control+k");
  await d.page.getByPlaceholder("Ism, telefon, ID yoki guruh…").fill("material");
  await d.page.waitForTimeout(500);
  if ((await d.page.locator("[cmdk-item]").allInnerTexts()).some((t) => /material/i.test(t))) throw new Error("search shows materials");
  await d.page.keyboard.press("Escape");
  for (const p of ["/materials", "/my/materials", "/courses/c-eng/materials"]) {
    await d.page.goto(`${BASE}${p}`); await settle(d.page);
    if (new URL(d.page.url()).pathname !== "/dashboard") throw new Error(`director ${p} → ${d.page.url()}`);
  }
  await d.context.close();
  // Teacher (phone): old link → Davomat.
  const t = await session("teacher.demo", "phone");
  await t.page.goto(`${BASE}/materials`); await settle(t.page);
  if (new URL(t.page.url()).pathname !== "/attendance") throw new Error(`teacher /materials → ${t.page.url()}`);
  await t.context.close();
  // Admin (desktop): registration confirmation text has no materials.
  const a = await session("admin.demo", "desktop");
  await a.page.goto(`${BASE}/students?new=1`);
  const dlg = a.page.locator("[role=dialog]");
  await dlg.getByLabel(/^Ism/).fill("Yangiboy");
  await dlg.getByLabel(/^Familiya/).fill("TEST Tekshiruv");
  await dlg.getByLabel("Telefon raqami").fill(`+998 94 ${String(Date.now()).slice(-7, -4)} ${String(Date.now()).slice(-4, -2)} ${String(Date.now()).slice(-2)}`);
  await dlg.getByRole("radio", { name: /Ingliz tili/ }).first().click();
  await dlg.locator("tbody input[type=checkbox]:not([disabled])").first().check();
  await dlg.getByRole("button", { name: "Ro'yxatga olish" }).click();
  await a.page.getByText("ro'yxatga olindi").first().waitFor({ timeout: 8000 });
  const confirm = await dlg.innerText();
  if (/material/i.test(confirm)) throw new Error("registration confirmation mentions materials");
  if (!/dars jadvali, kurslari, davomati/.test(confirm)) throw new Error("new confirmation text not shown");
  await shot(a.page, "flow-materials-registration-confirmation");
  await a.context.close();
});

async function task(name, user, size, start, fn) {
  if (ONLY || LANG !== "uz") return;
  log("task:", name);
  const { context, page } = await session(user, size);
  if (start) { await page.goto(`${BASE}${start}`); await settle(page); }
  let n = 0; const t0 = Date.now();
  const act = { click: async (l) => { n += 1; await l.click(); }, fill: async (l, v) => { n += 1; await l.fill(v); }, check: async (l) => { n += 1; await l.check(); } };
  try { await fn(page, act); report.tasks.push({ name, interactions: n, ms: Date.now() - t0, ok: true }); }
  catch (e) { report.tasks.push({ name, interactions: n, ms: Date.now() - t0, ok: false, error: e.message.split("\n")[0] }); }
  await context.close();
}
await task("O'quvchini topish (bosh sahifadan)", "admin.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "O'quvchilar", exact: true }));
  await act.fill(page.getByPlaceholder("Ism, telefon yoki ID"), "Saidov Aziz");
  await page.locator("tbody tr").filter({ hasText: "Saidov Aziz" }).first().waitFor();
});
await task("To'lov oynasini ochish (o'quvchilar ro'yxatidan)", "admin.demo", "desktop", "/students?filter=debtors", async (page, act) => {
  await act.click(page.locator("tbody tr").first().getByRole("button", { name: "To'lov" }));
  await page.locator("[role=dialog]").getByText("Oylik to'lov", { exact: true }).waitFor();
});
await task("Standart to'lov (oyna ochiq)", "admin.demo", "desktop", "/debts", async (page, act) => {
  await page.locator("tbody tr").first().getByRole("button", { name: "To'lov" }).click();
  const dlg = page.locator("[role=dialog]");
  const courses = dlg.getByRole("radiogroup", { name: "Qaysi kurs uchun" });
  if (await courses.count()) await act.click(courses.getByRole("radio").first());
  await act.click(dlg.getByRole("button", { name: /Qarz summasini qo'yish/ }));
  await act.click(dlg.getByRole("radio", { name: "Naqd pul" }));
  await act.click(dlg.getByRole("button", { name: /^Qabul qilish:/ }));
  await dlg.getByText("To'lov qabul qilindi").first().waitFor();
});
await task("Ustoz: bugungi darsga davomat (kirgandan keyin)", "teacher.demo", "phone", null, async (page, act) => {
  await act.click(page.locator("main a[href^='/lessons/']").first());
  await act.click(page.getByRole("button", { name: "Hammasi keldi" }));
  await act.click(page.getByRole("button", { name: /^(Saqlash|Qayta saqlash)$/ }));
  await page.getByText("Davomat saqlandi").first().waitFor();
});
await task("Xona bandligini tekshirish (bosh sahifadan)", "admin.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Xonalar", exact: true }));
  await page.getByText("Bo'sh vaqtlar").first().waitFor();
});
await task("Oylik hisobot Excelini yuklab olish (bosh sahifadan)", "director.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Hisobotlar", exact: true }));
  const dl = page.waitForEvent("download", { timeout: 30000 });
  await act.click(page.getByRole("button", { name: "Excel yuklab olish" }));
  await (await dl).path();
});
await task("Yangi o'quvchi + kurs + birinchi to'lov (bosh sahifadan)", "admin.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Tezkor amallar" }).getByRole("link", { name: /Yangi o'quvchi/ }));
  const dlg = page.locator("[role=dialog]");
  await act.fill(dlg.getByLabel(/^Ism/), "Vaqt");
  await act.fill(dlg.getByLabel(/^Familiya/), "Sinovov");
  await act.fill(dlg.getByLabel("Telefon raqami"), "+998 93 700 11 22");
  await act.click(dlg.getByRole("radio", { name: /Ingliz tili/ }));
  await act.check(dlg.locator("tbody input[type=checkbox]:not([disabled])").first());
  await act.click(dlg.getByRole("switch", { name: "Hozir to'lov qabul qilish" }));
  await act.click(dlg.getByRole("radio", { name: "Naqd pul" }));
  await act.click(dlg.getByRole("button", { name: "Ro'yxatga olish" }));
  await page.getByText("ro'yxatga olindi").first().waitFor();
});

// ---- 3. dead-button sweep ------------------------------------------------------------------
const SWEEP = ONLY || LANG !== "uz" ? {} : QUICK ? { "admin.demo": ["/dashboard", "/payments", "/debts"] } : {
  "director.demo": ["/dashboard", "/payments", "/debts", "/reports?section=accounting", "/settings", "/settings/billing", "/settings/branches", "/settings/calendar", "/settings/users", "/settings/roles", "/settings/general", "/courses"],
  "manager.demo": ["/dashboard", "/students", "/students/s-1", "/payments", "/debts", "/groups", "/groups/g-a1", "/teachers", "/reports", "/reports?section=accounting"],
  "admin.demo": ["/dashboard", "/students", "/students/s-1", "/payments", "/debts", "/groups", "/groups/g-a1", "/rooms", "/teachers", "/reports", "/reports?section=accounting", "/timetable?view=week"],
  "teacher.demo": ["/attendance"],
  "student.demo": ["/dashboard", "/my/payments", "/my/courses", "/my/attendance"],
};
const SKIP = /^(Chiqish|Kirish)$/;
for (const [user, paths] of Object.entries(SWEEP)) {
  const { context, page } = await session(user, user === "student.demo" ? "phone" : "desktop");
  for (const p of paths) {
    log("sweep:", user, p);
    await page.goto(`${BASE}${p}`); await settle(page);
    const IDLE = ":visible:not([aria-pressed=true]):not([aria-checked=true]):not([aria-selected=true]):not([disabled])";
    const names = await page.locator(`main button${IDLE}, header button${IDLE}`).evaluateAll((els) => [...new Set(els.map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim()).filter(Boolean))]);
    for (const name of names.slice(0, 40)) {
      if (SKIP.test(name)) continue;
      await page.goto(`${BASE}${p}`); await settle(page);
      const btn = page.locator("main button:visible, header button:visible").filter({ hasText: name }).first();
      const target = (await btn.count()) ? btn : page.getByRole("button", { name, exact: true }).first();
      if (!(await target.count()) || !(await target.isEnabled().catch(() => false))) continue;
      const url = page.url();
      await page.evaluate(() => { window.__mut = 0; window.__obs?.disconnect(); window.__obs = new MutationObserver((m) => { window.__mut += m.length; }); window.__obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); });
      const dl = page.waitForEvent("download", { timeout: 1500 }).then(() => true).catch(() => false);
      await target.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(450);
      const downloaded = await dl;
      const mutations = await page.evaluate(() => window.__mut ?? 0).catch(() => 1); // navigation replaced the document → it did something
      const changed = page.url() !== url || mutations > 0 || downloaded;
      report.buttonsChecked += 1;
      if (!changed) report.deadButtons.push(`${user} ${p}: "${name}"`);
      await page.keyboard.press("Escape").catch(() => {});
    }
  }
  await context.close();
}

}
// ---- 4. performance ------------------------------------------------------------------------
if (!ONLY && LANG === "uz") {
  const context = await browser.newContext({ viewport: SIZES.desktop });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  report.perf.login = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    const res = performance.getEntriesByType("resource");
    return { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd), firstContentfulPaintMs: Math.round(fcp?.startTime ?? 0), jsKB: Math.round(res.filter((r) => r.name.endsWith(".js")).reduce((t, r) => t + r.encodedBodySize, 0) / 1024) };
  });
  await page.fill("#username", "admin.demo"); await page.fill("#password", "demo1234");
  let t = Date.now();
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
  await page.locator("main h1").first().waitFor(); await page.waitForLoadState("networkidle");
  report.perf.loginToDashboardMs = Date.now() - t;
  report.perf.routes = {};
  for (const p of ["/students", "/payments", "/debts", "/timetable?view=week", "/groups/g-a1", "/reports"]) {
    t = Date.now();
    await page.goto(`${BASE}${p}`); await page.locator("main h1").first().waitFor(); await page.waitForLoadState("networkidle");
    report.perf.routes[p] = Date.now() - t;
  }
  // In-app navigation (what staff feel): click sidebar links, no page reload, until the new screen has its data.
  report.perf.spaClicks = {};
  await page.goto(`${BASE}/dashboard`); await page.waitForLoadState("networkidle");
  const nav = page.getByRole("navigation", { name: "Asosiy navigatsiya" });
  for (const name of ["O'quvchilar", "To'lovlar", "Qarzdorlar", "Dars jadvali", "Davomat", "Guruhlar", "Hisobotlar", "Bosh sahifa"]) {
    const link = nav.getByRole("link", { name, exact: true });
    if (!(await link.count())) continue;
    t = Date.now();
    await link.click();
    await page.waitForFunction(() => !document.querySelector("main [role=status], main .animate-pulse"), null, { timeout: 10000 }).catch(() => {});
    await page.waitForLoadState("networkidle");
    report.perf.spaClicks[name] = Date.now() - t;
  }
  await context.close();
  const d = await session("director.demo", "desktop");
  t = Date.now();
  await d.page.goto(`${BASE}/reports?section=accounting`); await settle(d.page); await d.page.getByText(/Tekshiruvlar/).first().waitFor();
  report.perf.accountingReportOpenMs = Date.now() - t;
  report.perf.longTasks = await d.page.evaluate(() => new Promise((resolve) => { const out = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => out.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true }); setTimeout(() => resolve(out), 300); }));
  await d.context.close();
}

await browser.close();
server.kill();
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ screens: report.screens.length, workflows: report.workflows, tasks: report.tasks, buttonsChecked: report.buttonsChecked, deadButtons: report.deadButtons, managerLeaks: report.managerLeaks, overflow: report.overflow, consoleErrors: report.consoleErrors.slice(0, 25), textProblems: report.textProblems, i18n: { untranslatedScreens: Object.keys(report.i18n.untranslated).length, missingKeys: report.i18n.missingKeys.length, clipped: report.i18n.clipped.length, placeholders: report.i18n.placeholders.length }, harnessErrors: report.harnessErrors, perf: report.perf }, null, 2));
process.exit(0);
