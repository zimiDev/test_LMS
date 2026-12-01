/**
 * Deterministic demo data for the mock API.
 * Dates are generated relative to "today" so the demo always has past,
 * current and upcoming lessons, paid months, debts and upcoming deadlines.
 */
import { DEFAULT_ROLE_PERMISSIONS } from "@/app/permissions";
import type {
  Adjustment, Application, AttendanceRecord, AuditEntry, BillingSettings, Branch, Course, Enrollment, Group, Holiday, Lesson, Material, MonthlyReport,
  Payment, PaymentMethod, Room, RolePermissions, Student, SystemSettings, Teacher, User,
} from "@/api/contracts";
import { NO_DISCOUNT, obligationsFor, studentAccount } from "@/domain/billing";

export interface MockDb {
  version: number;
  branches: Branch[];
  rooms: Room[];
  courses: Course[];
  teachers: Teacher[];
  students: Student[];
  groups: Group[];
  enrollments: Enrollment[];
  lessons: Lesson[];
  attendance: Record<string, AttendanceRecord[]>;
  applications: Application[];
  materials: Material[];
  users: User[];
  passwords: Record<string, string>;
  rolePermissions: RolePermissions;
  settings: SystemSettings;
  billing: BillingSettings;
  paymentMethods: PaymentMethod[];
  payments: Payment[];
  adjustments: Adjustment[];
  holidays: Holiday[];
  reports: MonthlyReport[];
  audit: AuditEntry[];
  seq: number;
  /** Receipt counter per year. */
  receipts: Record<string, number>;
  /** Months whose automatic month-end run already happened (simulated scheduler). */
  monthEndRuns: string[];
}

export const MOCK_DB_VERSION = 3;
export const DEMO_PASSWORD = "demo1234";

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1;
export const addMinutes = (time: string, minutes: number) => {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

const TOPICS: Record<string, string[]> = {
  "c-eng": ["Present Simple", "Present Continuous", "Past Simple", "Present Perfect", "Future forms", "Modal verbs", "Comparatives", "Reported speech"],
  "c-ielts": ["Skimming va scanning", "True/False/Not Given", "Matching headings", "Task 1: grafiklar", "Task 2: opinion essay", "Mock test"],
  "c-speak": ["Sayohat va hobbi", "Mening oilam", "Kino va musiqa", "Kelajak rejalari", "Sport", "Shahar hayoti"],
  "c-kids": ["Ranglar", "Hayvonlar", "Raqamlar 1–20", "Oila", "Ovqatlar", "Kiyimlar"],
  "c-py": ["O'zgaruvchilar", "Shart operatorlari", "Sikllar", "Funksiyalar", "Ro'yxat va lug'atlar", "Fayllar"],
  "c-web": ["HTML tuzilmasi", "Formalar", "Flexbox", "CSS Grid", "JavaScript asoslari", "DOM"],
  "c-math": ["Kasrlar", "Proporsiya", "Chiziqli tenglamalar", "Tengsizliklar", "Foizlar", "Koordinatalar"],
  "c-rus": ["Алфавит", "Существительное", "Прилагательное", "Глагол", "Падежи", "Диалог"],
};
const HOMEWORK = ["Darslikdagi 3 ta mashq", "10 ta yangi so'z yodlash", "Mustaqil ish varag'i", "Mini-loyiha davomi", "Matnni o'qib, savollarga javob"];

const FIRST_M = ["Aziz", "Sardor", "Kamron", "Jahongir", "Bobur", "Doniyor", "Islom", "Shohruh", "Akmal", "Javohir", "Firdavs", "Abdulloh", "Sanjar", "Otabek", "Asadbek", "Behruz", "Temur", "Ulug'bek"];
const FIRST_F = ["Madina", "Ziyoda", "Mohinur", "Sevara", "Nigora", "Gulnoza", "Shahzoda", "Malika", "Kamola", "Mubina", "Zarina", "Maftuna", "Robiya", "Sabina", "Dilnoza", "Laylo"];
const LAST = ["Saidov", "Qodirov", "Toirov", "Abdullayev", "Nazarov", "Yusupov", "Karimov", "Rashidov", "Ergashev", "Xasanov", "Aliyev", "Tursunov", "Mirzayev", "Sultonov", "Ismoilov", "Normatov", "Haydarov", "Rahmonov", "Sobirov", "Qosimov"];
const FATHER = ["Otabek", "Sherzod", "Bahodir", "Javohir", "Rustam", "Anvar", "Farhod", "Ilhom", "Botir", "Dilshod", "Akmal", "Nodir"];

export const DEFAULT_BILLING: BillingSettings = { defaultMode: "enrollment", calendarDueDay: 5, graceDays: 3, firstCalendarMonth: "prorated", freezePolicy: "skip", dueSoonDays: 5, roundTo: 1000 };

/** National days off, used for the demo holiday calendar (this year and next). */
const NATIONAL_HOLIDAYS: [string, string][] = [["01-01", "Yangi yil"], ["03-08", "Xalqaro xotin-qizlar kuni"], ["03-21", "Navro'z bayrami"], ["05-09", "Xotira va qadrlash kuni"], ["09-01", "Mustaqillik kuni"], ["10-01", "O'qituvchi va murabbiylar kuni"], ["12-08", "Konstitutsiya kuni"]];

export function buildSeed(now = new Date()): MockDb {
  const rand = mulberry32(20261130);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const todayIso = isoDate(today);
  const nowIso = now.toISOString();

  const hours = (start: string, end: string) => ({ start, end, days: [1, 2, 3, 4, 5, 6] });
  const branches: Branch[] = [
    { id: "b-chi", code: "CHI", name: "Chilonzor", address: "Toshkent, Chilonzor tumani", active: true, workingHours: hours("08:00", "21:00") },
    { id: "b-yun", code: "YUN", name: "Yunusobod", address: "Toshkent, Yunusobod tumani", active: true, workingHours: hours("08:00", "21:00") },
    { id: "b-sam", code: "SAM", name: "Samarqand", address: "Samarqand shahri", active: true, workingHours: hours("08:30", "20:00") },
  ];
  const holidays: Holiday[] = [today.getFullYear(), today.getFullYear() + 1].flatMap((y) => NATIONAL_HOLIDAYS.map(([md, name], i) => ({ id: `h-${y}-${i + 1}`, date: `${y}-${md}`, name, branchId: null })));
  const holidayOn = (date: string, branchId: string) => holidays.find((h) => h.date === date && (h.branchId === null || h.branchId === branchId));

  const rooms: Room[] = [
    { id: "r-101", name: "101-xona", branchId: "b-chi", capacity: 16, equipment: "Proyektor, doska", online: false, active: true },
    { id: "r-102", name: "102-xona", branchId: "b-chi", capacity: 20, equipment: "Doska", online: false, active: true },
    { id: "r-103", name: "103-xona", branchId: "b-chi", capacity: 12, equipment: "Proyektor, audio", online: false, active: true },
    { id: "r-chi-online", name: "Onlayn (Zoom)", branchId: "b-chi", capacity: 50, equipment: "—", online: true, active: true },
    { id: "r-204", name: "204-xona", branchId: "b-yun", capacity: 14, equipment: "Kompyuterlar", online: false, active: true },
    { id: "r-205", name: "205-xona", branchId: "b-yun", capacity: 14, equipment: "Kompyuterlar, proyektor", online: false, active: true },
    { id: "r-yun-k2", name: "Kompyuter xonasi 2", branchId: "b-yun", capacity: 12, equipment: "Kompyuterlar", online: false, active: true },
    { id: "r-3", name: "3-xona", branchId: "b-sam", capacity: 14, equipment: "Doska", online: false, active: true },
    { id: "r-7", name: "7-xona", branchId: "b-sam", capacity: 16, equipment: "Proyektor", online: false, active: true },
  ];
  const priceSince = isoDate(addDays(today, -200));
  const C = (id: string, name: string, level: string, description: string, durationMonths: number, totalLessons: number, lessonMinutes: number, monthlyFee: number): Course =>
    ({ id, name, level, description, durationMonths, totalLessons, lessonMinutes, active: true, monthlyFee, priceHistory: [{ from: priceSince, fee: monthlyFee, by: "Yo'ldoshev Anvar" }] });
  const courses: Course[] = [
    C("c-eng", "Ingliz tili (General)", "A1–B1", "Umumiy ingliz tili: grammatika, lug'at, nutq.", 9, 72, 90, 450_000),
    C("c-ielts", "IELTS 6.5", "B2+", "IELTS imtihoniga tayyorgarlik.", 6, 48, 90, 750_000),
    C("c-speak", "Speaking club", "A2+", "Og'zaki nutq amaliyoti.", 3, 24, 90, 250_000),
    C("c-kids", "Kids English", "7–11 yosh", "Bolalar uchun o'yin orqali ingliz tili.", 9, 48, 60, 400_000),
    C("c-py", "Python asoslari", "Boshlang'ich", "Dasturlash asoslari Python tilida.", 9, 72, 90, 600_000),
    C("c-web", "Frontend", "O'rta", "HTML, CSS, JavaScript.", 6, 72, 90, 650_000),
    C("c-math", "Matematika 7-sinf", "7-sinf", "Maktab dasturi bo'yicha matematika.", 9, 72, 90, 380_000),
    C("c-rus", "Rus tili", "Boshlang'ich", "Rus tili asoslari.", 9, 72, 90, 350_000),
  ];
  const fee = (courseId: string) => courses.find((c) => c.id === courseId)!.monthlyFee!;
  const teachers: Teacher[] = [
    { id: "t-karimova", firstName: "Dilnoza", lastName: "Karimova", middleName: "Anvarovna", phone: "+998 90 111 22 01", email: "d.karimova@kingdom.uz", branchId: "b-chi", subjects: ["Ingliz tili", "IELTS"], maxWeeklyHours: 20, active: true },
    { id: "t-ashurov", firstName: "Temur", lastName: "Ashurov", middleName: "Rustamovich", phone: "+998 90 111 22 06", email: "t.ashurov@kingdom.uz", branchId: "b-chi", subjects: ["Speaking club", "Kids English", "Ingliz tili"], maxWeeklyHours: 20, active: true },
    { id: "t-rahimov", firstName: "Jasur", lastName: "Rahimov", middleName: "Akmalovich", phone: "+998 90 111 22 02", email: "j.rahimov@kingdom.uz", branchId: "b-yun", subjects: ["Python"], maxWeeklyHours: 20, active: true },
    { id: "t-sobirov", firstName: "Bekzod", lastName: "Sobirov", middleName: "Farhodovich", phone: "+998 90 111 22 04", email: "b.sobirov@kingdom.uz", branchId: "b-yun", subjects: ["HTML/CSS", "JavaScript"], maxWeeklyHours: 20, active: true },
    { id: "t-usmonova", firstName: "Malika", lastName: "Usmonova", middleName: "Olimovna", phone: "+998 90 111 22 03", email: "m.usmonova@kingdom.uz", branchId: "b-sam", subjects: ["Matematika"], maxWeeklyHours: 20, active: true },
    { id: "t-ergasheva", firstName: "Nilufar", lastName: "Ergasheva", middleName: "Baxtiyorovna", phone: "+998 90 111 22 05", email: "n.ergasheva@kingdom.uz", branchId: "b-sam", subjects: ["Rus tili"], maxWeeklyHours: 20, active: true },
  ];
  const groupStart = isoDate(addDays(today, -125));
  const G = (id: string, name: string, courseId: string, branchId: string, teacherId: string, roomId: string, days: number[], startTime: string, capacity: number, durationMinutes = 90): Group =>
    ({ id, name, courseId, branchId, teacherId, roomId, days, startTime, durationMinutes, capacity, startDate: groupStart, endDate: null, status: "active" });
  const groups: Group[] = [
    G("g-a1", "English A1", "c-eng", "b-chi", "t-karimova", "r-101", [1, 3], "14:00", 16),
    G("g-a1b", "English A1 (2)", "c-eng", "b-chi", "t-ashurov", "r-101", [2, 4], "14:00", 16),
    G("g-a1e", "English A1 (kechki)", "c-eng", "b-chi", "t-karimova", "r-102", [1, 3], "18:00", 16),
    G("g-ielts", "IELTS 6.5", "c-ielts", "b-chi", "t-karimova", "r-103", [2, 4], "17:00", 12),
    G("g-speak", "Speaking club", "c-speak", "b-chi", "t-ashurov", "r-102", [5], "14:00", 20),
    G("g-kids", "Kids B", "c-kids", "b-chi", "t-ashurov", "r-102", [1, 5], "16:00", 12, 60),
    G("g-py", "Python Basic", "c-py", "b-yun", "t-rahimov", "r-204", [2, 4], "16:00", 12),
    G("g-web", "Frontend", "c-web", "b-yun", "t-sobirov", "r-205", [1, 3], "18:00", 14),
    G("g-math", "Matematika 7", "c-math", "b-sam", "t-usmonova", "r-7", [1, 4], "15:00", 16),
    G("g-rus", "Rus tili", "c-rus", "b-sam", "t-ergasheva", "r-3", [2, 5], "09:00", 14),
  ];
  const ADMIN_OF: Record<string, [string, string]> = { "b-chi": ["u-admin", "Mirzayeva Shahlo"], "b-yun": ["u-admin-yun", "Qosimova Nigora"], "b-sam": ["u-admin-sam", "Raximova Feruza"] };

  // ---- students + enrollments ------------------------------------------------
  const students: Student[] = [];
  const enrollments: Enrollment[] = [];
  const used = new Set<string>();
  let studentSeq = 0;
  const newStudent = (branchId: string, fixed?: [string, string, string, boolean]): Student => {
    let first: string, last: string, father: string, female: boolean;
    if (fixed) [last, first, father, female] = fixed;
    else {
      do { female = rand() < 0.5; first = pick(female ? FIRST_F : FIRST_M); last = pick(LAST); } while (used.has(first + last));
      father = pick(FATHER);
    }
    used.add(first + last);
    studentSeq += 1;
    const daysAgo = studentSeq === 1 ? 118 : studentSeq % 9 === 0 ? Math.floor(rand() * 6) : 10 + Math.floor(rand() * 110);
    const lastName = female && /(ov|ev)$/.test(last) ? `${last}a` : last;
    const s: Student = {
      id: `s-${studentSeq}`, code: `KE-${String(10000 + studentSeq)}`, firstName: first, lastName, middleName: `${father}${female ? "ovna" : "ovich"}`,
      birthDate: isoDate(new Date(2006 + Math.floor(rand() * 10), Math.floor(rand() * 12), 1 + Math.floor(rand() * 27))),
      phone: `+998 9${Math.floor(rand() * 10)} ${100 + Math.floor(rand() * 899)} ${10 + Math.floor(rand() * 89)} ${10 + Math.floor(rand() * 89)}`,
      guardianName: `${last} ${father}`, guardianPhone: `+998 9${Math.floor(rand() * 10)} ${100 + Math.floor(rand() * 899)} ${10 + Math.floor(rand() * 89)} ${10 + Math.floor(rand() * 89)}`,
      branchId, status: "active", registeredAt: addDays(today, -daysAgo).toISOString(), registeredByName: ADMIN_OF[branchId][1], notes: "",
    };
    students.push(s);
    return s;
  };
  const enroll = (student: Student, group: Group, status: Enrollment["status"] = "active") => {
    const start = student.registeredAt.slice(0, 10) > group.startDate ? student.registeredAt.slice(0, 10) : group.startDate;
    const by = ADMIN_OF[group.branchId][1];
    const history: Enrollment["history"] = [{ at: start + "T09:00:00.000Z", action: "enrolled", by, note: group.name }];
    const freezes: Enrollment["freezes"] = [];
    if (status === "frozen") { const from = isoDate(addDays(today, -6)); history.push({ at: addDays(today, -6).toISOString(), action: "frozen", by, note: "Kasallik sababli" }); freezes.push({ from, to: null, reason: "Kasallik sababli" }); }
    if (status === "terminated") history.push({ at: addDays(today, -20).toISOString(), action: "terminated", by, note: "Boshqa shaharga ko'chdi" });
    const r = rand();
    const discount = r < 0.1 ? { kind: "percent" as const, value: 10, reason: "Aka-uka chegirmasi" } : r < 0.14 ? { kind: "amount" as const, value: 50_000, reason: "Olimpiada g'olibi" } : NO_DISCOUNT;
    enrollments.push({
      id: `e-${enrollments.length + 1}`, studentId: student.id, groupId: group.id, courseId: group.courseId, branchId: group.branchId, status, startDate: start,
      endDate: status === "terminated" ? isoDate(addDays(today, -20)) : null, history, freezes, transferredFrom: null,
      billing: { mode: group.branchId === "b-sam" ? "calendar" : "enrollment", versions: [{ from: start, monthlyFee: fee(group.courseId), discount, setBy: by, reason: "Ro'yxatga olishda" }] },
    });
  };
  const SIZES: Record<string, number> = { "g-a1": 14, "g-a1b": 9, "g-a1e": 16, "g-ielts": 11, "g-speak": 6, "g-kids": 8, "g-py": 7, "g-web": 6, "g-math": 12, "g-rus": 10 };
  const FIXED: Record<string, [string, string, string, boolean][]> = {
    "g-a1": [["Saidov", "Aziz", "Otabek", false], ["Qodirova", "Madina", "Sherzod", true], ["Toirov", "Sardor", "Bahodir", false]],
  };
  groups.forEach((group) => {
    const fixed = FIXED[group.id] ?? [];
    for (let i = 0; i < SIZES[group.id]; i += 1) {
      const s = newStudent(group.branchId, fixed[i]);
      const status = i === 4 && group.id === "g-a1" ? "frozen" : i === 7 && group.id === "g-math" ? "terminated" : "active";
      enroll(s, group, status);
    }
  });
  // Multi-course: speaking club also takes 10 students from the A1 groups.
  const speak = groups.find((g) => g.id === "g-speak")!;
  enrollments.filter((e) => (e.groupId === "g-a1" || e.groupId === "g-a1b") && e.status === "active").slice(0, 10)
    .forEach((e) => enroll(students.find((s) => s.id === e.studentId)!, speak));

  // ---- lessons + attendance ---------------------------------------------------
  const lessons: Lesson[] = [];
  const attendance: Record<string, AttendanceRecord[]> = {};
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const topicIndex: Record<string, number> = {};
  groups.forEach((group) => {
    for (let d = new Date(`${group.startDate}T00:00:00`); d <= addDays(today, 28); d = addDays(d, 1)) {
      if (!group.days.includes(isoWeekday(d))) continue;
      const date = isoDate(d);
      const end = addMinutes(group.startTime, group.durationMinutes);
      const [eh, em] = end.split(":").map(Number);
      const past = d < today || (date === todayIso && eh * 60 + em <= nowMinutes);
      const holiday = holidayOn(date, group.branchId);
      const t = holiday ? topicIndex[group.id] ?? 0 : (topicIndex[group.id] = (topicIndex[group.id] ?? -1) + 1);
      const topics = TOPICS[group.courseId];
      const lesson: Lesson = {
        id: `l-${lessons.length + 1}`, groupId: group.id, courseId: group.courseId, branchId: group.branchId, teacherId: group.teacherId, roomId: group.roomId,
        date, start: group.startTime, end, topic: !holiday && (past || d <= addDays(today, 3)) ? topics[t % topics.length] : "", homework: past && !holiday ? pick(HOMEWORK) : "",
        status: holiday ? "cancelled" : past ? "done" : "scheduled", cancelReason: holiday ? `Bayram: ${holiday.name}` : "", attendanceTaken: false,
      };
      const daysAgo = Math.round((today.getTime() - d.getTime()) / 86400000);
      if (past && !holiday && !(daysAgo <= 2 && ["g-speak", "g-ielts", "g-a1b"].includes(group.id))) {
        lesson.attendanceTaken = true;
        attendance[lesson.id] = enrollments
          .filter((e) => e.groupId === group.id && e.startDate <= date && (!e.endDate || e.endDate >= date) && !(e.status === "frozen" && daysAgo <= 6))
          .map((e) => {
            const r = rand();
            const mark: AttendanceRecord["mark"] = r < 0.84 ? "present" : r < 0.9 ? "late" : r < 0.97 ? "absent" : "excused";
            const grade = mark !== "absent" && mark !== "excused" && rand() < 0.45 ? 6 + Math.floor(rand() * 7) : null;
            return { studentId: e.studentId, mark, grade, note: "" };
          });
      }
      lessons.push(lesson);
    }
  });
  const cancel = lessons.find((l) => l.groupId === "g-kids" && l.status === "done" && l.date < todayIso && l.date >= isoDate(addDays(today, -7)));
  if (cancel) { cancel.status = "cancelled"; cancel.cancelReason = "Ustoz kasal"; cancel.attendanceTaken = false; delete attendance[cancel.id]; }
  const wed = addDays(today, ((3 - isoWeekday(today) + 7) % 7) || 7);
  lessons.push({ id: `l-${lessons.length + 1}`, groupId: "g-ielts", courseId: "c-ielts", branchId: "b-chi", teacherId: "t-karimova", roomId: "r-103", date: isoDate(wed), start: "14:00", end: "15:30", topic: "Qo'shimcha dars: Mock test", homework: "", status: "scheduled", cancelReason: "", attendanceTaken: false });

  const applications: Application[] = [
    { id: "a-1", fullName: "Xasanova Gulnoza", phone: "+998 90 777 12 34", courseId: "c-eng", branchId: "b-chi", preferredTime: "Se, Pa kechqurun", source: "Instagram", createdAt: addDays(today, -2).toISOString(), status: "new" },
    { id: "a-2", fullName: "Normatov Shohruh", phone: "+998 93 210 44 01", courseId: "c-ielts", branchId: "b-chi", preferredTime: "Dam olish kuni", source: "Tavsiya", createdAt: addDays(today, -9).toISOString(), status: "new" },
    { id: "a-3", fullName: "Sultonova Zarina", phone: "+998 97 300 66 18", courseId: "c-kids", branchId: "b-chi", preferredTime: "Du, Ju 16:00", source: "Telefon", createdAt: addDays(today, -1).toISOString(), status: "new" },
    { id: "a-4", fullName: "Ismoilov Asadbek", phone: "+998 99 145 23 70", courseId: "c-eng", branchId: "b-chi", preferredTime: "Ertalab", source: "Sayt", createdAt: addDays(today, -16).toISOString(), status: "new" },
    { id: "a-5", fullName: "Jo'rayev Behruz", phone: "+998 90 552 81 09", courseId: "c-py", branchId: "b-yun", preferredTime: "Se, Pa 16:00", source: "Instagram", createdAt: addDays(today, -4).toISOString(), status: "new" },
  ];
  const materials: Material[] = courses.flatMap((c, i) => [
    { id: `m-${i * 2 + 1}`, courseId: c.id, title: `${c.name}: kurs dasturi`, url: "https://kingdom.uz/materials/syllabus.pdf", kind: "file" as const, addedAt: addDays(today, -40).toISOString() },
    { id: `m-${i * 2 + 2}`, courseId: c.id, title: `${TOPICS[c.id][3]} — qo'shimcha material`, url: "https://kingdom.uz/materials/extra", kind: "link" as const, addedAt: addDays(today, -3).toISOString() },
  ]);

  // ---- money ---------------------------------------------------------------------------
  const billing = { ...DEFAULT_BILLING };
  const paymentMethods: PaymentMethod[] = [
    { id: "pm-cash", name: "Naqd pul", active: true, needsReference: false },
    { id: "pm-card", name: "Plastik karta (Uzcard/Humo)", active: true, needsReference: false },
    { id: "pm-click", name: "Click", active: true, needsReference: true },
    { id: "pm-payme", name: "Payme", active: true, needsReference: true },
    { id: "pm-bank", name: "Bank o'tkazmasi", active: true, needsReference: true },
  ];
  const METHOD_WEIGHTS: [string, number][] = [["pm-cash", 0.4], ["pm-card", 0.65], ["pm-click", 0.8], ["pm-payme", 0.93], ["pm-bank", 1]];
  const method = () => { const r = rand(); return METHOD_WEIGHTS.find(([, w]) => r < w)![0]; };
  const payments: Payment[] = [];
  const receipts: Record<string, number> = {};
  let tx = 0;
  const addPayment = (p: Pick<Payment, "studentId" | "branchId" | "enrollmentId" | "amount" | "date" | "kind"> & Partial<Payment>) => {
    tx += 1;
    const year = p.date.slice(0, 4);
    receipts[year] = (receipts[year] ?? 0) + 1;
    const [uid, uname] = ADMIN_OF[p.branchId];
    const m = p.methodId ?? method();
    const pay: Payment = {
      id: `TX-${String(tx).padStart(6, "0")}`, receiptNo: `KV-${year}-${String(receipts[year]).padStart(6, "0")}`, methodId: m,
      reference: paymentMethods.find((x) => x.id === m)!.needsReference ? `${Math.floor(100000000 + rand() * 899999999)}` : "", note: "",
      createdAt: `${p.date}T${pad(9 + Math.floor(rand() * 9))}:${pad(Math.floor(rand() * 60))}:00.000Z`, createdBy: uid, createdByName: uname,
      status: "active", voidReason: "", voidedAt: null, voidedByName: "", correctionOf: null, correctedBy: null, ...p,
    };
    payments.push(pay);
    return pay;
  };
  const clampDate = (iso: string, min: string) => (iso < min ? min : iso > todayIso ? todayIso : iso);
  const shift = (iso: string, n: number) => isoDate(addDays(new Date(`${iso}T00:00:00`), n));
  const withBilling = enrollments as (Enrollment & { billing: NonNullable<Enrollment["billing"]> })[];
  students.forEach((s) => {
    const own = withBilling.filter((e) => e.studentId === s.id);
    const obs = own.flatMap((e) => obligationsFor(e, billing, todayIso)).filter((o) => o.status !== "frozen").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const started = obs.filter((o) => o.periodStart <= todayIso);
    const r = rand();
    // s-1 (the demo student) keeps the newest month of each course unpaid: shows debt and a deadline.
    const profile = s.id === "s-1" ? "late1" : r < 0.66 ? "good" : r < 0.8 ? "late1" : r < 0.88 ? "late2" : r < 0.94 ? "partial" : "advance";
    const lastOf = new Map<string, string>();
    started.forEach((o) => lastOf.set(o.enrollmentId, o.id));
    started.forEach((o, i) => {
      const isLast = lastOf.get(o.enrollmentId) === o.id;
      if ((profile === "late1" && isLast) || (profile === "late2" && i >= started.length - 2)) return;
      const amount = profile === "partial" && isLast ? Math.round(o.amount / 2 / 1000) * 1000 : o.amount;
      if (amount <= 0) return;
      const date = clampDate(shift(o.dueDate, Math.floor(rand() * 8) - 4), s.registeredAt.slice(0, 10));
      addPayment({ kind: "payment", studentId: s.id, branchId: s.branchId, enrollmentId: rand() < 0.6 ? o.enrollmentId : null, amount, date });
    });
    if (profile === "advance") {
      const next = obs.find((o) => o.periodStart > todayIso);
      if (next) addPayment({ kind: "payment", studentId: s.id, branchId: s.branchId, enrollmentId: next.enrollmentId, amount: next.amount, date: shift(todayIso, -1 - Math.floor(rand() * 4)) });
    }
  });
  payments.sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));

  // One corrected payment, one refund and one write-off so every report sheet has data.
  const adjustments: Adjustment[] = [];
  const wrong = payments.find((p) => p.branchId === "b-chi" && p.date >= shift(todayIso, -25) && p.amount >= 400_000);
  if (wrong) {
    const fixed = addPayment({ kind: "payment", studentId: wrong.studentId, branchId: wrong.branchId, enrollmentId: wrong.enrollmentId, amount: wrong.amount, date: wrong.date, methodId: "pm-card", correctionOf: wrong.id, note: "Usul tuzatildi" });
    Object.assign(wrong, { status: "voided", voidReason: "To'lov usuli noto'g'ri tanlangan (karta o'rniga naqd)", voidedAt: fixed.createdAt, voidedByName: wrong.createdByName, correctedBy: fixed.id });
  }
  const advanceStudent = students.find((s) => {
    const acc = studentAccount(withBilling.filter((e) => e.studentId === s.id), payments.filter((p) => p.studentId === s.id), [], billing, todayIso);
    return acc.credit >= 100_000;
  });
  if (advanceStudent) addPayment({ kind: "refund", studentId: advanceStudent.id, branchId: advanceStudent.branchId, enrollmentId: null, amount: 100_000, date: todayIso, methodId: "pm-cash", note: "Ortiqcha to'lov qaytarildi" });
  const lateStudent = students.find((s) => s.id !== "s-1" && studentAccount(withBilling.filter((e) => e.studentId === s.id), payments.filter((p) => p.studentId === s.id), [], billing, todayIso).overdue > 100_000);
  if (lateStudent) {
    const acc = studentAccount(withBilling.filter((e) => e.studentId === lateStudent.id), payments.filter((p) => p.studentId === lateStudent.id), [], billing, todayIso);
    const ob = acc.obligations.find((o) => o.status === "overdue")!;
    adjustments.push({ id: "ADJ-000001", obligationId: ob.id, enrollmentId: ob.enrollmentId, studentId: lateStudent.id, branchId: lateStudent.branchId, amount: 50_000, reason: "Kasallik sababli 2 dars qoldirildi", date: shift(todayIso, -3), createdAt: addDays(today, -3).toISOString(), createdByName: ADMIN_OF[lateStudent.branchId][1] });
  }

  const firstStudent = students[0];
  const U = (id: string, username: string, fullName: string, role: User["role"], branchId: string | null, personId: string | null): User =>
    ({ id, username, fullName, role, branchId, personId, active: true, email: `${username.replace(".demo", "")}@kingdom.uz`, lastLoginAt: null });
  const users: User[] = [
    U("u-director", "director.demo", "Yo'ldoshev Anvar", "director", null, null),
    U("u-manager", "manager.demo", "Xolmatov Rustam", "manager", null, null),
    U("u-admin", "admin.demo", "Mirzayeva Shahlo", "admin", "b-chi", null),
    U("u-admin-yun", "admin2.demo", "Qosimova Nigora", "admin", "b-yun", null),
    U("u-admin-sam", "admin3.demo", "Raximova Feruza", "admin", "b-sam", null),
    U("u-teacher", "teacher.demo", "Karimova Dilnoza", "teacher", "b-chi", "t-karimova"),
    U("u-teacher2", "teacher2.demo", "Ashurov Temur", "teacher", "b-chi", "t-ashurov"),
    U("u-student", "student.demo", `${firstStudent.lastName} ${firstStudent.firstName}`, "student", firstStudent.branchId, firstStudent.id),
  ];
  const passwords = Object.fromEntries(users.map((u) => [u.id, DEMO_PASSWORD]));

  return {
    version: MOCK_DB_VERSION, branches, rooms, courses, teachers, students, groups, enrollments, lessons, attendance, applications, materials, users, passwords,
    rolePermissions: JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS)),
    settings: { organizationName: "Kingdom Education", academicYear: "2026–2027", gradeScale: 12, attendanceEditDays: 7, defaultLessonMinutes: 90, sessionTimeoutMinutes: 480 },
    billing, paymentMethods, payments, adjustments, holidays, reports: [],
    audit: [{ id: "au-1", at: nowIso, userId: "u-director", userName: "Tizim", action: "seed", entity: "system", entityId: "-", details: "Demo ma'lumotlar yaratildi" }],
    seq: 1000, receipts, monthEndRuns: [],
  };
}
