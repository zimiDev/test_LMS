/**
 * Browser verification of the built LMS (run `npm run build` first):
 *   node scripts/ui-check.mjs [outDir] [--quick]
 *
 * Starts `vite preview`, signs in as every role and:
 *  1. screenshots each role's screens at desktop / tablet / phone sizes,
 *  2. runs the real workflows (registration + first payment, payment intake, refund guard,
 *     attendance on a phone, timetable drag, course with price, monthly Excel export + file check),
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
const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
mkdirSync(OUT, { recursive: true });

const SIZES = { desktop: { width: 1440, height: 900 }, tablet: { width: 1024, height: 768 }, phone: { width: 390, height: 844 } };
const BAD_TEXT = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|January|February|December|November|Monday|Wednesday|Loading|Search|Close|Previous|Next|undefined|NaN|null)\b|\bM\d{1,2} \d{1,2}\b/;
const MONEY_TEXT = /so'm|To'lov|Qarz|Tushum|Kvitansiya|Avans|narx/i;
const report = { screens: [], workflows: [], tasks: [], consoleErrors: [], textProblems: [], deadButtons: [], buttonsChecked: 0, managerLeaks: [], perf: {}, harnessErrors: [] };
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
async function session(username, size = "desktop") {
  if (!browser.isConnected()) { report.harnessErrors.push("browser disconnected — relaunched"); browser = await launch(); }
  const context = await browser.newContext({ viewport: SIZES[size], locale: "uz-UZ", timezoneId: "Asia/Tashkent", acceptDownloads: true });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") report.consoleErrors.push(`${username}@${size}: ${m.text()}`); });
  page.on("pageerror", (e) => report.consoleErrors.push(`${username}@${size} PAGEERROR: ${e.message}`));
  await page.goto(`${BASE}/login`);
  await page.fill("#username", username);
  await page.fill("#password", "demo1234");
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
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
  const file = join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: !!opts.full });
  report.screens.push(file);
  return text;
}
const slug = (p) => p.replace(/[/?=&]+/g, "_").replace(/^_/, "") || "root";

const PLAN = {
  "director.demo": { desktop: ["/dashboard", "/payments", "/debts", "/accounting", "/students", "/groups", "/timetable?view=week", "/teachers", "/reports", "/settings", "/settings/billing", "/settings/branches", "/settings/calendar", "/settings/users", "/settings/roles", "/settings/general", "/settings/audit", "/courses", "/rooms"], tablet: ["/dashboard", "/debts"], phone: ["/dashboard", "/payments"] },
  "manager.demo": { desktop: ["/dashboard", "/students", "/groups", "/groups/g-a1", "/timetable?view=week", "/teachers", "/courses", "/reports"], phone: ["/dashboard"] },
  "admin.demo": { desktop: ["/dashboard", "/students", "/students/s-1", "/students/s-1?tab=money", "/students/s-1?tab=courses", "/payments", "/debts", "/timetable?view=week", "/timetable?view=day", "/attendance", "/groups", "/groups/g-a1", "/enrollments", "/teachers", "/rooms", "/reports", "/reports?view=branch", "/settings", "/settings/billing"], tablet: ["/dashboard", "/timetable?view=week", "/students"], phone: ["/dashboard", "/timetable", "/students", "/payments"] },
  "teacher.demo": { desktop: ["/dashboard", "/timetable", "/groups", "/reports"], phone: ["/dashboard", "/timetable", "/groups", "/reports"] },
  "student.demo": { phone: ["/dashboard", "/timetable", "/my/payments", "/my/homework", "/my/progress", "/my/courses", "/my/attendance"], desktop: ["/dashboard", "/my/payments"] },
};

if (!PERF_ONLY) {
// ---- 1. screens ----------------------------------------------------------------------
for (const [user, sizes] of Object.entries(PLAN)) {
  for (const [size, paths] of Object.entries(sizes)) {
    const { context, page } = await session(user, size);
    for (const p of paths) {
      const text = await shot(page, `${user.split(".")[0]}-${size}-${slug(p)}`, p);
      if (user === "manager.demo") { const hit = text.match(MONEY_TEXT); if (hit) report.managerLeaks.push(`${p} @${size}: "${hit[0]}"`); }
    }
    await context.close();
  }
}

async function workflow(name, fn) {
  log("workflow:", name);
  try { await fn(); report.workflows.push(`PASS ${name}`); } catch (e) { report.workflows.push(`FAIL ${name}: ${e.message.split("\n")[0]}`); }
}
log("screens done:", report.screens.length);

// ---- 2. workflows ----------------------------------------------------------------------
await workflow("manager: finance is hidden from navigation and blocked by URL", async () => {
  const { context, page } = await session("manager.demo", "desktop");
  const nav = await page.locator("aside nav").innerText();
  for (const word of ["To'lovlar", "Qarzdorlar", "Oylik hisobot", "Sozlamalar"]) if (nav.includes(word)) throw new Error(`nav shows ${word}`);
  for (const p of ["/payments", "/debts", "/accounting", "/settings/billing", "/my/payments"]) {
    await page.goto(`${BASE}${p}`); await settle(page);
    if (!(await page.getByText("Bu sahifa sizning rolingiz uchun emas").count())) throw new Error(`${p} is not blocked`);
  }
  await page.goto(`${BASE}/students?id=s-1`); await settle(page);
  const drawer = await page.locator("[role=dialog]").innerText();
  if (MONEY_TEXT.test(drawer)) throw new Error(`student card shows money: ${drawer.match(MONEY_TEXT)[0]}`);
  await shot(page, "flow-manager-student-card");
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
await workflow("admin: take a payment in 3 steps from the debtor list and see the list update", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/debts`); await settle(page);
  const before = await page.locator("tbody tr").count();
  await page.locator("tbody tr").first().getByRole("button", { name: "To'lov" }).click();
  const dlg = page.locator("[role=dialog]");
  for (const label of ["Qarz", "Oylik to'lov", "To'lov muddati", "Kechikish"]) await dlg.getByText(label, { exact: true }).first().waitFor();
  await dlg.getByRole("button", { name: /Qarzni to'liq yopish/ }).click();
  await dlg.getByRole("radio", { name: "Plastik karta (Uzcard/Humo)" }).click();
  await dlg.getByText("3. Tekshiring va tasdiqlang").waitFor();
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
  await dlg.getByRole("button", { name: "To'lovni saqlash" }).click();
  await dlg.getByText("Summani tanlang yoki kiriting").waitFor();
  await dlg.getByText("To'lov usulini tanlang").waitFor();
  await shot(page, "flow-payment-phone-validation");
  await context.close();
});

await workflow("admin: student profile — header facts, three main actions, rare actions in a menu", async () => {
  const { context, page } = await session("admin.demo", "desktop");
  await page.goto(`${BASE}/students/s-1`); await settle(page);
  for (const b of ["To'lov qabul qilish", "Kurs qo'shish", "Tahrirlash"]) await page.getByRole("button", { name: b }).first().waitFor();
  for (const t of ["Umumiy", "Kurslar", "To'lovlar", "Davomat", "Natijalar", "Faoliyat tarixi"]) await page.getByRole("tab", { name: new RegExp(`^${t}`) }).waitFor();
  await page.getByRole("button", { name: "Boshqa amallar" }).click();
  for (const m of ["Guruhni almashtirish", "O'qishni yakunlash", "Arxivlash"]) await page.getByRole("menuitem", { name: m }).first().waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Faoliyat tarixi" }).click();
  await page.getByText("Ro'yxatga olindi").first().waitFor();
  await shot(page, "flow-profile-history");
  await page.getByRole("tab", { name: "Kurslar" }).click();
  await shot(page, "flow-profile-courses");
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
await workflow("teacher: attendance on phone", async () => {
  const { context, page } = await session("teacher.demo", "phone");
  const link = page.locator("a[href^='/lessons/']").first();
  await link.click();
  await page.getByRole("button", { name: "Hammasi keldi" }).waitFor();
  await shot(page, "flow-teacher-lesson");
  await page.getByRole("radio", { name: "Kelmadi" }).first().click().catch(() => {});
  const save = page.getByRole("button", { name: "Saqlash" });
  if (await save.isEnabled()) { await save.click(); await page.getByText("Saqlandi").first().waitFor({ timeout: 5000 }); }
  await shot(page, "flow-teacher-lesson-saved");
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
  const feedback = (await page.getByText("Dars ko'chirildi").count()) + (await page.getByText("Bu vaqtda to'qnashuv bor").count()) + (await page.getByText("Saqlanmadi").count());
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

await workflow("director: monthly accounting report → checks → Excel with 10 sheets", async () => {
  const { context, page } = await session("director.demo", "desktop");
  await page.goto(`${BASE}/accounting`); await settle(page);
  await page.locator("tbody tr").first().click();
  await page.getByText("Tekshiruvlar").first().waitFor();
  await shot(page, "flow-accounting-report", null, { full: true });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Excel yuklab olish" }).click()]);
  const file = join(OUT, await download.suggestedFilename());
  await download.saveAs(file);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const names = wb.worksheets.map((w) => w.name);
  if (names.length !== 10 || !names[0].startsWith("01") || !names[9].startsWith("10")) throw new Error(`sheets: ${names.join(", ")}`);
  const tx = wb.getWorksheet(names[4]);
  const header = tx.getRow(4).values.filter(Boolean);
  for (const col of ["Tranzaksiya ID", "Kvitansiya", "O'quvchi ID", "Filial", "Yozilish ID", "To'lov usuli", "Summa", "Administrator"]) if (!header.includes(col)) throw new Error(`05 missing column ${col}`);
  const totalRow = tx.getRow(tx.rowCount);
  const formula = totalRow.values.find((v) => v && typeof v === "object" && "formula" in v);
  if (!formula || !String(formula.formula).startsWith("SUBTOTAL(109")) throw new Error("05 has no SUBTOTAL totals row");
  if (!tx.autoFilter) throw new Error("05 has no autofilter");
  const summary = wb.getWorksheet(names[0]);
  let checks = 0; summary.eachRow((r) => { if (r.getCell(7).value === "OK") checks += 1; });
  if (checks < 7) throw new Error(`summary shows ${checks} passing checks`);
  report.workflows.push(`INFO excel: ${names.join(" | ")}`);
  await context.close();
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
async function task(name, user, size, start, fn) {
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
  await act.click(dlg.getByRole("button", { name: /Qarzni to'liq yopish/ }));
  await act.click(dlg.getByRole("radio", { name: "Naqd pul" }));
  await act.click(dlg.getByRole("button", { name: /^Qabul qilish:/ }));
  await dlg.getByText("To'lov qabul qilindi").first().waitFor();
});
await task("Bugungi davomatni ochish (bosh sahifadan)", "admin.demo", "desktop", "/dashboard", async (page, act) => {
  const direct = page.locator("main").getByRole("link", { name: "Davomat", exact: true });
  if (await direct.count()) await act.click(direct.first());
  else { await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Davomat", exact: true })); await act.click(page.locator("main a[href^='/lessons/']").first()); }
  await page.getByText(/O'quvchilar \(\d+\)/).first().waitFor();
});
await task("Xona bandligini tekshirish (bosh sahifadan)", "admin.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Xonalar", exact: true }));
  await page.getByText("Bo'sh vaqtlar").first().waitFor();
});
await task("Oylik hisobot Excelini yuklab olish (bosh sahifadan)", "director.demo", "desktop", "/dashboard", async (page, act) => {
  await act.click(page.getByRole("navigation", { name: "Asosiy navigatsiya" }).getByRole("link", { name: "Oylik hisobot", exact: true }));
  const dl = page.waitForEvent("download", { timeout: 30000 });
  await act.click(page.locator("tbody tr").first().getByRole("button", { name: /Excel/ }));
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
const SWEEP = QUICK ? { "admin.demo": ["/dashboard", "/payments", "/debts"] } : {
  "director.demo": ["/dashboard", "/payments", "/debts", "/accounting", "/settings", "/settings/billing", "/settings/branches", "/settings/calendar", "/settings/users", "/settings/roles", "/settings/general", "/courses"],
  "manager.demo": ["/dashboard", "/students", "/groups", "/teachers", "/reports"],
  "admin.demo": ["/dashboard", "/students", "/students/s-1", "/payments", "/debts", "/attendance", "/groups", "/enrollments", "/rooms", "/teachers", "/reports", "/timetable?view=week"],
  "teacher.demo": ["/dashboard", "/groups", "/reports"],
  "student.demo": ["/dashboard", "/my/payments", "/my/progress", "/my/homework", "/my/courses", "/my/attendance"],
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
{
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
  await d.page.goto(`${BASE}/accounting`); await settle(d.page); await d.page.locator("tbody tr").first().click(); await d.page.getByText("Tekshiruvlar").first().waitFor();
  report.perf.accountingReportOpenMs = Date.now() - t;
  report.perf.longTasks = await d.page.evaluate(() => new Promise((resolve) => { const out = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => out.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true }); setTimeout(() => resolve(out), 300); }));
  await d.context.close();
}

await browser.close();
server.kill();
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ screens: report.screens.length, workflows: report.workflows, tasks: report.tasks, buttonsChecked: report.buttonsChecked, deadButtons: report.deadButtons, managerLeaks: report.managerLeaks, consoleErrors: report.consoleErrors.slice(0, 25), textProblems: report.textProblems, perf: report.perf }, null, 2));
process.exit(0);
