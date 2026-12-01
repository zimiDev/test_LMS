/**
 * Seed data for the frontend-only demo.
 *
 * Everything here is generated deterministically (fixed PRNG seed) so every
 * fresh browser sees the same people, groups and grades. Lesson dates are
 * relative to "today", so the schedule always has past, current and upcoming
 * lessons. The live, mutable copy of this data lives in `mock-db.ts`.
 */

export type Person = { first_name: string; middle_name: string; last_name: string };
export type GroupName = { en: string; ua: string };

export type DemoGroup = {
  degree: string;
  course: number;
  group: GroupName;
  specialty: string;
  disciplines: Record<string, number>;
  class_teacher_edbo: number;
  branch: string;
  course_fee: number;
  /** discipline name -> teacher edbo_id */
  teachers: Record<string, number>;
};

export type DemoTeacher = Person & {
  edbo_id: number;
  date_of_birth: string;
  role: "teachers";
  disciplines: string[];
  specialities: string[];
  branch: string;
  email: string;
  phone: string;
};

export type DemoStudent = Person & {
  edbo_id: number;
  date_of_birth: string;
  role: "students";
  speciality: string;
  degree: string;
  course: number;
  group: GroupName;
  start_of_study: string;
  complete_of_study: string;
  class_teacher_edbo: number;
  branch: string;
  course_fee: number;
  email: string;
  phone: string;
};

export type DemoAdmin = Person & { edbo_id: number; date_of_birth: string; role: "admins"; email: string; phone: string };

export type DemoLesson = {
  lesson_id: string;
  position: number;
  subject: string;
  homework: string;
  topic: string;
  grade: string;
  /** DD-MM-YYYY */
  date: string;
  classroom: string;
  teacher: Person;
  teacher_edbo: number;
  group: GroupName;
  event: { startAt: string; endAt: string };
};

/** edbo_id -> discipline -> date (DD-MM-YYYY) -> grade */
export type DemoGrades = Record<string, Record<string, Record<string, number>>>;

export type DemoAssessment = { edbo_id: number; student: Person; discipline: Record<string, Record<string, number>> };

export type DemoPayment = { id: string; studentId: number; amount: number; date: string; method: string; note: string };

export type DemoAccount = {
  username: string;
  password: string;
  role: "admin" | "teacher" | "student";
  edbo_id: number;
  label: string;
  email: string;
};

export type DemoDb = {
  version: number;
  seededAt: string;
  admins: DemoAdmin[];
  teachers: DemoTeacher[];
  students: DemoStudent[];
  groups: DemoGroup[];
  lessons: DemoLesson[];
  grades: DemoGrades;
  payments: DemoPayment[];
  accounts: DemoAccount[];
};

export const DB_VERSION = 2;
export const GRADE_SYSTEM = "12-point";
export const PAYMENT_METHODS = ["Naqd", "Karta", "Click", "Payme"] as const;

const BRANCH = {
  chilonzor: "Toshkent — Chilonzor",
  yunusobod: "Toshkent — Yunusobod",
  samarqand: "Samarqand",
};

export const DEMO_BRANCHES = [
  { id: "chilonzor", name: BRANCH.chilonzor, activeStudents: 126, revenue: 48_600_000, expenses: 14_200_000, debt: 7_850_000 },
  { id: "yunusobod", name: BRANCH.yunusobod, activeStudents: 98, revenue: 39_450_000, expenses: 11_600_000, debt: 5_200_000 },
  { id: "samarqand", name: BRANCH.samarqand, activeStudents: 74, revenue: 27_800_000, expenses: 8_900_000, debt: 3_650_000 },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDayKey = (d: Date) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
const addDays = (d: Date, days: number) => {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
};
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/** Rough "pair number" from the lesson start time. */
export const positionFromTime = (start: string) => Math.max(1, Math.floor((Number(start.slice(0, 2)) - 8) / 2) + 1);

// ---------------------------------------------------------------------------
// Static reference data
// ---------------------------------------------------------------------------

const TEACHERS: DemoTeacher[] = [
  { edbo_id: 810001, first_name: "Dilnoza", middle_name: "Anvarovna", last_name: "Karimova", date_of_birth: "1991-03-12", role: "teachers", disciplines: ["Ingliz tili", "IELTS Reading", "IELTS Writing"], specialities: ["Ingliz tili", "IELTS"], branch: BRANCH.chilonzor, email: "d.karimova@kingdom.demo", phone: "+998 90 111 22 01" },
  { edbo_id: 810002, first_name: "Jasur", middle_name: "Akmalovich", last_name: "Rahimov", date_of_birth: "1994-07-28", role: "teachers", disciplines: ["Python asoslari", "Kompyuter savodxonligi"], specialities: ["Python"], branch: BRANCH.yunusobod, email: "j.rahimov@kingdom.demo", phone: "+998 90 111 22 02" },
  { edbo_id: 810003, first_name: "Malika", middle_name: "Olimovna", last_name: "Usmonova", date_of_birth: "1988-11-05", role: "teachers", disciplines: ["Matematika", "Geometriya"], specialities: ["Matematika"], branch: BRANCH.samarqand, email: "m.usmonova@kingdom.demo", phone: "+998 90 111 22 03" },
  { edbo_id: 810004, first_name: "Bekzod", middle_name: "Farhodovich", last_name: "Sobirov", date_of_birth: "1996-01-19", role: "teachers", disciplines: ["HTML va CSS", "JavaScript"], specialities: ["Frontend dasturlash"], branch: BRANCH.yunusobod, email: "b.sobirov@kingdom.demo", phone: "+998 90 111 22 04" },
  { edbo_id: 810005, first_name: "Nilufar", middle_name: "Baxtiyorovna", last_name: "Ergasheva", date_of_birth: "1985-09-30", role: "teachers", disciplines: ["Rus tili", "Nutq madaniyati"], specialities: ["Rus tili"], branch: BRANCH.samarqand, email: "n.ergasheva@kingdom.demo", phone: "+998 90 111 22 05" },
  { edbo_id: 810006, first_name: "Temur", middle_name: "Rustamovich", last_name: "Ashurov", date_of_birth: "1998-05-14", role: "teachers", disciplines: ["Speaking club"], specialities: ["Ingliz tili"], branch: BRANCH.chilonzor, email: "t.ashurov@kingdom.demo", phone: "+998 90 111 22 06" },
];

const ADMINS: DemoAdmin[] = [
  { edbo_id: 900001, first_name: "Shahlo", middle_name: "Ikromovna", last_name: "Mirzayeva", date_of_birth: "1987-02-02", role: "admins", email: "admin@kingdom.demo", phone: "+998 90 000 00 01" },
  { edbo_id: 900002, first_name: "Rustam", middle_name: "Jamshidovich", last_name: "Xolmatov", date_of_birth: "1990-06-21", role: "admins", email: "r.xolmatov@kingdom.demo", phone: "+998 90 000 00 02" },
];

type LessonPlan = { subject: string; teacher: number; weekdays: number[]; start: string; end: string; room: string; hours: number };
type GroupPlan = {
  en: string;
  ua: string;
  speciality: string;
  branch: string;
  fee: number;
  classTeacher: number;
  birthYears: [number, number];
  lessons: LessonPlan[];
};

// weekdays: 0 = Sunday ... 6 = Saturday
const GROUP_PLANS: GroupPlan[] = [
  {
    en: "KED-CHI-ENG-A1", ua: "Chilonzor • English A1", speciality: "Ingliz tili", branch: BRANCH.chilonzor, fee: 600_000, classTeacher: 810001, birthYears: [2009, 2012],
    lessons: [
      { subject: "Ingliz tili", teacher: 810001, weekdays: [1, 3], start: "14:00", end: "15:30", room: "101-xona", hours: 72 },
      { subject: "Speaking club", teacher: 810006, weekdays: [5], start: "14:00", end: "15:30", room: "102-xona", hours: 24 },
    ],
  },
  {
    en: "KED-YUN-IT-PY", ua: "Yunusobod • Python Basic", speciality: "Python", branch: BRANCH.yunusobod, fee: 500_000, classTeacher: 810002, birthYears: [2007, 2010],
    lessons: [
      { subject: "Python asoslari", teacher: 810002, weekdays: [2, 4], start: "16:00", end: "17:30", room: "204-xona", hours: 72 },
      { subject: "Kompyuter savodxonligi", teacher: 810002, weekdays: [6], start: "10:00", end: "11:30", room: "Kompyuter xonasi 2", hours: 24 },
    ],
  },
  {
    en: "KED-SAM-MATH-7", ua: "Samarqand • Matematika 7", speciality: "Matematika", branch: BRANCH.samarqand, fee: 450_000, classTeacher: 810003, birthYears: [2012, 2013],
    lessons: [
      { subject: "Matematika", teacher: 810003, weekdays: [1, 4], start: "15:00", end: "16:30", room: "7-xona", hours: 72 },
      { subject: "Geometriya", teacher: 810003, weekdays: [6], start: "11:00", end: "12:30", room: "7-xona", hours: 36 },
    ],
  },
  {
    en: "KED-CHI-IELTS", ua: "Chilonzor • IELTS 6.5", speciality: "IELTS", branch: BRANCH.chilonzor, fee: 900_000, classTeacher: 810001, birthYears: [2003, 2008],
    lessons: [
      { subject: "IELTS Reading", teacher: 810001, weekdays: [2, 4], start: "17:00", end: "18:30", room: "103-xona", hours: 48 },
      { subject: "IELTS Writing", teacher: 810001, weekdays: [6], start: "13:00", end: "14:30", room: "103-xona", hours: 48 },
    ],
  },
  {
    en: "KED-YUN-WEB", ua: "Yunusobod • Frontend", speciality: "Frontend dasturlash", branch: BRANCH.yunusobod, fee: 750_000, classTeacher: 810004, birthYears: [2000, 2007],
    lessons: [
      { subject: "HTML va CSS", teacher: 810004, weekdays: [1, 3], start: "18:00", end: "19:30", room: "205-xona", hours: 36 },
      { subject: "JavaScript", teacher: 810004, weekdays: [5], start: "18:00", end: "19:30", room: "205-xona", hours: 72 },
    ],
  },
  {
    en: "KED-SAM-RUS", ua: "Samarqand • Rus tili", speciality: "Rus tili", branch: BRANCH.samarqand, fee: 400_000, classTeacher: 810005, birthYears: [2010, 2014],
    lessons: [
      { subject: "Rus tili", teacher: 810005, weekdays: [2, 5], start: "09:00", end: "10:30", room: "3-xona", hours: 72 },
      { subject: "Nutq madaniyati", teacher: 810005, weekdays: [3], start: "09:00", end: "10:30", room: "3-xona", hours: 24 },
    ],
  },
];

const TOPICS: Record<string, string[]> = {
  "Ingliz tili": ["Present Simple", "Present Continuous", "Past Simple", "Present Perfect", "Future forms", "Modal verbs", "Comparatives", "Reported speech"],
  "Speaking club": ["Sayohat va hobbi", "Mening oilam", "Kino va musiqa", "Kelajak rejalari", "Sport", "Shahar hayoti"],
  "Python asoslari": ["O'zgaruvchilar va turlar", "Shart operatorlari", "Sikllar", "Funksiyalar", "Ro'yxat va lug'atlar", "Fayllar bilan ishlash", "Modullar", "OOP asoslari"],
  "Kompyuter savodxonligi": ["Operatsion tizim", "Fayl tizimi", "Internet xavfsizligi", "Ofis dasturlari", "Elektron pochta"],
  Matematika: ["Natural sonlar", "Kasrlar", "Proporsiya", "Chiziqli tenglamalar", "Tengsizliklar", "Foizlar", "Koordinata tekisligi"],
  Geometriya: ["Burchaklar", "Uchburchaklar", "Perimetr va yuza", "Aylana", "Simmetriya"],
  "IELTS Reading": ["Skimming va scanning", "True/False/Not Given", "Matching headings", "Sentence completion", "Mock test"],
  "IELTS Writing": ["Task 1: grafiklar", "Task 1: jarayonlar", "Task 2: opinion essay", "Task 2: discussion essay", "Coherence va cohesion"],
  "HTML va CSS": ["HTML tuzilmasi", "Formalar", "Flexbox", "CSS Grid", "Responsiv dizayn", "Animatsiyalar"],
  JavaScript: ["O'zgaruvchilar va turlar", "Funksiyalar", "DOM bilan ishlash", "Hodisalar", "Fetch va Promise", "Massiv metodlari"],
  "Rus tili": ["Алфавит и звуки", "Существительное", "Прилагательное", "Глагол", "Падежи", "Диалог в магазине"],
  "Nutq madaniyati": ["Нутқ одоби", "Публичное выступление", "Пересказ текста", "Деловое письмо"],
};

const HOMEWORK: Record<string, string[]> = {
  "Ingliz tili": ["Workbook 1–3-mashqlar", "10 ta yangi so'z yodlash", "Matnni tarjima qilish", "Grammatika testi"],
  "Speaking club": ["2 daqiqalik nutq tayyorlash", "Dialog yozish", "Podcast tinglash"],
  "Python asoslari": ["5 ta masala yechish", "Kalkulyator dasturi", "Ro'yxat va lug'at mashqlari", "Mini-loyiha"],
  "Kompyuter savodxonligi": ["Prezentatsiya tayyorlash", "Jadval tuzish", "Test topshirish"],
  Matematika: ["36–40-masalalar", "Mustaqil ish varag'i", "Darslikdagi 5 ta misol"],
  Geometriya: ["Chizmalar chizish", "12–15-masalalar"],
  "IELTS Reading": ["Cambridge 17, Test 2", "Vocabulary list 4", "Timed reading"],
  "IELTS Writing": ["250 so'zli esse", "Task 1 hisobot", "Esse tahrirlash"],
  "HTML va CSS": ["Landing sahifa maketi", "Forma sahifasi", "Responsiv galereya"],
  JavaScript: ["To-do ilova", "DOM mashqlari", "API bilan ishlash"],
  "Rus tili": ["Упр. 1–4", "Выучить 15 слов", "Прочитать текст"],
  "Nutq madaniyati": ["Подготовить выступление", "Написать письмо"],
};

const MALE_NAMES = ["Aziz", "Sardor", "Kamron", "Jahongir", "Bobur", "Doniyor", "Islom", "Shohruh", "Akmal", "Javohir", "Firdavs", "Abdulloh", "Mirjalol", "Sanjar", "Otabek", "Asadbek", "Muhammadali", "Behruz"];
const FEMALE_NAMES = ["Madina", "Ziyoda", "Mohinur", "Sevara", "Nigora", "Dilorom", "Gulnoza", "Shahzoda", "Malika", "Kamola", "Mubina", "Zarina", "Maftuna", "Hulkar", "Robiya", "Sabina"];
const SURNAMES = ["Saidov", "Qodirov", "Toirov", "Abdullayev", "Nazarov", "Yusupov", "Karimov", "Rashidov", "Ergashev", "Xasanov", "Aliyev", "Tursunov", "Mirzayev", "Sultonov", "Ismoilov", "Normatov", "Jo'rayev", "Haydarov", "Rahmonov", "Sobirov"];
const FATHER_NAMES = ["Otabek", "Sherzod", "Bahodir", "Javohir", "Rustam", "Anvar", "Farhod", "Ilhom", "Botir", "Dilshod", "Shuhrat", "Akmal", "Nodir", "Ulug'bek"];

/** Pre-existing demo students kept with their original identities. */
const FIXED_STUDENTS: Record<number, Person & { date_of_birth: string; payments: [number, string, string, string][] }> = {
  100101: { first_name: "Aziz", middle_name: "Otabekovich", last_name: "Saidov", date_of_birth: "2010-05-14", payments: [[300_000, "Naqd", "Birinchi qisman to'lov", "tolov-001"]] },
  100102: { first_name: "Madina", middle_name: "Sherzodovna", last_name: "Qodirova", date_of_birth: "2011-02-09", payments: [[600_000, "Karta", "Kurs uchun to'liq to'lov", "tolov-002"]] },
  100103: { first_name: "Sardor", middle_name: "Bahodirovich", last_name: "Toirov", date_of_birth: "2010-11-22", payments: [[400_000, "Click", "Qisman to'lov", "tolov-003"]] },
  100201: { first_name: "Kamron", middle_name: "Javohirovich", last_name: "Abdullayev", date_of_birth: "2009-08-30", payments: [[500_000, "Payme", "Kurs uchun to'liq to'lov", "tolov-004"]] },
  100301: { first_name: "Ziyoda", middle_name: "Rustamovna", last_name: "Nazarova", date_of_birth: "2011-04-17", payments: [[250_000, "Naqd", "Qisman to'lov", "tolov-005"]] },
};

const STUDENTS_PER_GROUP = 7;
const LESSON_WINDOW = { pastDays: 35, futureDays: 21 };

const feminine = (surname: string) => (surname.endsWith("ov") || surname.endsWith("ev") ? `${surname}a` : surname);
const patronymic = (father: string, female: boolean) => `${father}${female ? "ovna" : "ovich"}`;
export const personOf = (p: Person): Person => ({ first_name: p.first_name, middle_name: p.middle_name, last_name: p.last_name });

// ---------------------------------------------------------------------------
// Seed builder
// ---------------------------------------------------------------------------

export function buildSeed(): DemoDb {
  const rand = mulberry32(20261130);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
  const today = startOfToday();
  const teacherById = new Map(TEACHERS.map((t) => [t.edbo_id, t]));

  const studyStart = new Date(today.getFullYear(), today.getMonth() - 2, 1);
  const studyEnd = new Date(studyStart.getFullYear(), studyStart.getMonth() + 6, 0);

  const groups: DemoGroup[] = GROUP_PLANS.map((plan) => ({
    degree: "Kurs",
    course: 1,
    group: { en: plan.en, ua: plan.ua },
    specialty: `${plan.speciality} — ${plan.branch}`,
    disciplines: Object.fromEntries(plan.lessons.map((l) => [l.subject, l.hours])),
    class_teacher_edbo: plan.classTeacher,
    branch: plan.branch,
    course_fee: plan.fee,
    teachers: Object.fromEntries(plan.lessons.map((l) => [l.subject, l.teacher])),
  }));

  // --- Students -----------------------------------------------------------
  const students: DemoStudent[] = [];
  const usedNames = new Set<string>();
  GROUP_PLANS.forEach((plan, groupIndex) => {
    for (let n = 1; n <= STUDENTS_PER_GROUP; n += 1) {
      const edbo_id = 100_000 + (groupIndex + 1) * 100 + n;
      const fixed = FIXED_STUDENTS[edbo_id];
      let person: Person;
      let dob: string;
      if (fixed) {
        person = personOf(fixed);
        dob = fixed.date_of_birth;
      } else {
        do {
          const female = rand() < 0.5;
          person = {
            first_name: pick(female ? FEMALE_NAMES : MALE_NAMES),
            last_name: female ? feminine(pick(SURNAMES)) : pick(SURNAMES),
            middle_name: patronymic(pick(FATHER_NAMES), female),
          };
        } while (usedNames.has(`${person.last_name} ${person.first_name}`));
        const [fromYear, toYear] = plan.birthYears;
        const year = fromYear + Math.floor(rand() * (toYear - fromYear + 1));
        dob = `${year}-${pad(1 + Math.floor(rand() * 12))}-${pad(1 + Math.floor(rand() * 28))}`;
      }
      usedNames.add(`${person.last_name} ${person.first_name}`);
      students.push({
        ...person,
        edbo_id,
        date_of_birth: dob,
        role: "students",
        speciality: plan.speciality,
        degree: "Kurs",
        course: 1,
        group: { en: plan.en, ua: plan.ua },
        start_of_study: isoDate(studyStart),
        complete_of_study: isoDate(studyEnd),
        class_teacher_edbo: plan.classTeacher,
        branch: plan.branch,
        course_fee: plan.fee,
        email: `student${edbo_id}@kingdom.demo`,
        phone: `+998 9${Math.floor(rand() * 10)} ${100 + Math.floor(rand() * 900)} ${pad(Math.floor(rand() * 100))} ${pad(Math.floor(rand() * 100))}`,
      });
    }
  });

  // --- Lessons ------------------------------------------------------------
  const lessons: DemoLesson[] = [];
  GROUP_PLANS.forEach((plan) => {
    plan.lessons.forEach((lp, subjectIndex) => {
      const teacher = teacherById.get(lp.teacher)!;
      const topics = TOPICS[lp.subject] ?? ["Mavzu"];
      const homework = HOMEWORK[lp.subject] ?? ["Uy vazifasi"];
      let counter = 0;
      for (let offset = -LESSON_WINDOW.pastDays; offset <= LESSON_WINDOW.futureDays; offset += 1) {
        const day = addDays(today, offset);
        if (!lp.weekdays.includes(day.getDay())) continue;
        const iso = isoDate(day);
        lessons.push({
          lesson_id: `l-${plan.en}-${iso.replace(/-/g, "")}-${subjectIndex + 1}`.toLowerCase(),
          position: positionFromTime(lp.start),
          subject: lp.subject,
          topic: topics[counter % topics.length],
          homework: offset > 7 ? "" : homework[counter % homework.length],
          grade: GRADE_SYSTEM,
          date: toDayKey(day),
          classroom: lp.room,
          teacher: personOf(teacher),
          teacher_edbo: teacher.edbo_id,
          group: { en: plan.en, ua: plan.ua },
          event: { startAt: `${iso}T${lp.start}:00`, endAt: `${iso}T${lp.end}:00` },
        });
        counter += 1;
      }
    });
  });
  lessons.sort((a, b) => a.event.startAt.localeCompare(b.event.startAt));

  // --- Grades (one per attended past lesson) -------------------------------
  const grades: DemoGrades = {};
  const now = Date.now();
  students.forEach((student) => {
    const skill = 6 + rand() * 5.5; // average level between 6 and 11.5
    const byDiscipline: Record<string, Record<string, number>> = {};
    lessons
      .filter((l) => l.group.en === student.group.en && new Date(l.event.endAt).getTime() < now)
      .forEach((lesson) => {
        if (rand() > 0.85) return; // absent / not graded
        const grade = Math.round(skill + (rand() - 0.5) * 4);
        (byDiscipline[lesson.subject] ||= {})[lesson.date] = Math.min(12, Math.max(1, grade));
      });
    grades[String(student.edbo_id)] = byDiscipline;
  });

  // --- Payments -------------------------------------------------------------
  const payments: DemoPayment[] = [];
  let paymentNo = 6;
  students.forEach((student) => {
    const fixed = FIXED_STUDENTS[student.edbo_id];
    if (fixed) {
      fixed.payments.forEach(([amount, method, note, id], i) => {
        payments.push({ id, studentId: student.edbo_id, amount, method, note, date: isoDate(addDays(today, -20 + i * 5)) });
      });
      return;
    }
    const roll = rand();
    const id = () => `tolov-${String(paymentNo++).padStart(3, "0")}`;
    const date = () => isoDate(addDays(today, -Math.floor(rand() * 40)));
    if (roll < 0.45) {
      payments.push({ id: id(), studentId: student.edbo_id, amount: student.course_fee, method: pick(PAYMENT_METHODS), note: "Kurs uchun to'liq to'lov", date: date() });
    } else if (roll < 0.8) {
      const first = Math.round((student.course_fee * (0.3 + rand() * 0.3)) / 50_000) * 50_000;
      payments.push({ id: id(), studentId: student.edbo_id, amount: first, method: pick(PAYMENT_METHODS), note: "Birinchi qisman to'lov", date: date() });
      if (rand() < 0.5) {
        const second = Math.min(student.course_fee - first, 100_000 + Math.round(rand() * 2) * 50_000);
        if (second > 0) payments.push({ id: id(), studentId: student.edbo_id, amount: second, method: pick(PAYMENT_METHODS), note: "Ikkinchi qisman to'lov", date: date() });
      }
    }
    // else: no payment yet (debtor)
  });
  payments.sort((a, b) => b.date.localeCompare(a.date));

  const accounts: DemoAccount[] = [
    { username: "admin.demo", password: "admin123", role: "admin", edbo_id: 900001, label: "Administrator", email: "admin@kingdom.demo" },
    { username: "teacher.demo", password: "teacher123", role: "teacher", edbo_id: 810001, label: "Ustoz — Dilnoza Karimova", email: "d.karimova@kingdom.demo" },
    { username: "teacher2.demo", password: "teacher123", role: "teacher", edbo_id: 810002, label: "Ustoz — Jasur Rahimov", email: "j.rahimov@kingdom.demo" },
    { username: "student.demo", password: "student123", role: "student", edbo_id: 100101, label: "O'quvchi — Aziz Saidov", email: "student100101@kingdom.demo" },
    { username: "student2.demo", password: "student123", role: "student", edbo_id: 100201, label: "O'quvchi — Kamron Abdullayev", email: "student100201@kingdom.demo" },
  ];

  return {
    version: DB_VERSION,
    seededAt: new Date().toISOString(),
    admins: ADMINS.map((a) => ({ ...a })),
    teachers: TEACHERS.map((t) => ({ ...t, disciplines: [...t.disciplines], specialities: [...t.specialities] })),
    students,
    groups,
    lessons,
    grades,
    payments,
    accounts,
  };
}

// ---------------------------------------------------------------------------
// Static snapshot (read-only) for components that just need sample data.
// Live, mutable data should be read through `mock-db.ts` / `apiFetch`.
// ---------------------------------------------------------------------------

const SNAPSHOT = buildSeed();

export const DEMO_GROUPS = { skilled_worker: SNAPSHOT.groups };
export const DEMO_TEACHERS = SNAPSHOT.teachers;
export const DEMO_STUDENTS = SNAPSHOT.students;
export const DEMO_LESSONS = SNAPSHOT.lessons;
export const DEMO_PAYMENTS = SNAPSHOT.payments;
export const DEMO_ASSESSMENTS: DemoAssessment[] = SNAPSHOT.students.map((s) => ({
  edbo_id: s.edbo_id,
  student: personOf(s),
  discipline: SNAPSHOT.grades[String(s.edbo_id)] ?? {},
}));
