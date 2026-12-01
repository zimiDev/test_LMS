/**
 * In-browser mock backend.
 *
 * Holds a mutable copy of the seed data from `demo-data.ts`, persists it to
 * localStorage and answers every `/api/v1/...` request the pages make, so
 * create / update / delete flows behave like they would against a real API.
 * Use `resetMockDb()` (button on the login page) to restore the seed.
 */
import {
  buildSeed,
  DB_VERSION,
  GRADE_SYSTEM,
  personOf,
  positionFromTime,
  toDayKey,
  type DemoAccount,
  type DemoDb,
  type DemoGroup,
  type DemoLesson,
  type DemoPayment,
  type DemoStudent,
  type DemoTeacher,
} from "@/lib/demo-data";

const STORAGE_KEY = "kingdom-demo-db";
const LEGACY_KEYS = ["kingdom-demo-payments"];

let db: DemoDb | null = null;

function getDb(): DemoDb {
  if (db) return db;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDb;
      if (parsed?.version === DB_VERSION) {
        db = parsed;
        return db;
      }
    }
  } catch {
    // corrupted / unavailable storage -> fall back to a fresh seed
  }
  db = buildSeed();
  return db;
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getDb()));
  } catch {
    // storage full or blocked: keep working in memory
  }
}

export function resetMockDb() {
  db = buildSeed();
  try {
    localStorage.removeItem(STORAGE_KEY);
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}

const clone = <T,>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

export class MockApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "MockApiError";
  }
}
const fail = (status: number, message: string): never => {
  throw new MockApiError(status, message);
};

// ---------------------------------------------------------------------------
// Public helpers used directly by pages that have no API endpoint
// ---------------------------------------------------------------------------

/** Accounts as seeded, for the "demo accounts" list on the login page. */
export const DEMO_LOGIN_HINTS = buildSeed().accounts.map(({ username, password, label, role }) => ({ username, password, label, role }));

export function authenticate(username: string, password: string): DemoAccount {
  const account = getDb().accounts.find((a) => a.username === username.trim());
  if (!account || account.password !== password) fail(401, "Login yoki parol noto'g'ri.");
  return clone(account!);
}

export const getMockStudents = (): DemoStudent[] => clone(getDb().students);
export const getMockGroups = (): DemoGroup[] => clone(getDb().groups);
export const getMockLessons = (): DemoLesson[] => clone(getDb().lessons);
export const getMockPayments = (): DemoPayment[] => clone(getDb().payments);

export function addMockPayment(payment: Omit<DemoPayment, "id">): DemoPayment[] {
  const data = getDb();
  if (!data.students.some((s) => s.edbo_id === payment.studentId)) fail(404, "O'quvchi topilmadi");
  data.payments.unshift({ ...payment, id: `tolov-${Date.now().toString(36)}` });
  persist();
  return clone(data.payments);
}

// ---------------------------------------------------------------------------
// Request handling
// ---------------------------------------------------------------------------

export type MockContext = { role?: string; username?: string };

type AnyUser = DemoStudent | DemoTeacher | DemoDb["admins"][number];

const normalizeRole = (role?: string) => {
  const r = (role || "").toLowerCase();
  if (r.startsWith("student")) return "students" as const;
  if (r.startsWith("teacher")) return "teachers" as const;
  if (r.startsWith("admin")) return "admins" as const;
  return undefined;
};

function currentAccount(ctx: MockContext): DemoAccount {
  const data = getDb();
  const byName = ctx.username ? data.accounts.find((a) => a.username === ctx.username) : undefined;
  if (byName) return byName;
  const role = normalizeRole(ctx.role);
  const byRole = data.accounts.find((a) => normalizeRole(a.role) === role);
  if (!byRole) fail(401, "Avtorizatsiyadan o'tilmagan");
  return byRole!;
}

function allUsers(): AnyUser[] {
  const data = getDb();
  return [...data.admins, ...data.teachers, ...data.students];
}

const findUser = (edbo: number) => allUsers().find((u) => u.edbo_id === edbo);
const findGroup = (en: string) => getDb().groups.find((g) => g.group.en.toLowerCase() === en.toLowerCase());
const requireGroup = (en: string) => findGroup(en) ?? fail(404, `Guruh topilmadi: ${en}`);

function teacherPerson(edbo: number) {
  const teacher = getDb().teachers.find((t) => t.edbo_id === edbo);
  return teacher ? personOf(teacher) : { first_name: "—", middle_name: "", last_name: "Biriktirilmagan" };
}

function meStudent(ctx: MockContext): DemoStudent {
  const account = currentAccount(ctx);
  const student = getDb().students.find((s) => s.edbo_id === account.edbo_id);
  return student ?? fail(404, "O'quvchi profili topilmadi");
}

const byStart = (a: DemoLesson, b: DemoLesson) => a.event.startAt.localeCompare(b.event.startAt);

function parseEdbo(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) fail(422, "EDBO ID musbat butun son bo'lishi kerak");
  return n;
}

function requireFields(body: Record<string, unknown>, fields: string[]) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || body[f] === "");
  if (missing.length) fail(422, `Majburiy maydonlar to'ldirilmagan: ${missing.join(", ")}`);
}

/** Moves every reference from one edbo_id to another (used when an ID is edited). */
function remapEdbo(from: number, to: number) {
  const data = getDb();
  if (data.grades[String(from)]) {
    data.grades[String(to)] = data.grades[String(from)];
    delete data.grades[String(from)];
  }
  data.payments.forEach((p) => p.studentId === from && (p.studentId = to));
  data.accounts.forEach((a) => a.edbo_id === from && (a.edbo_id = to));
  data.lessons.forEach((l) => l.teacher_edbo === from && (l.teacher_edbo = to));
  data.students.forEach((s) => s.class_teacher_edbo === from && (s.class_teacher_edbo = to));
  data.groups.forEach((g) => {
    if (g.class_teacher_edbo === from) g.class_teacher_edbo = to;
    Object.keys(g.teachers).forEach((d) => g.teachers[d] === from && (g.teachers[d] = to));
  });
}

function lessonEvent(date: string, start = "14:00", end = "15:30") {
  const [day, month, year] = date.split("-");
  const iso = `${year}-${month}-${day}`;
  return { startAt: `${iso}T${start}:00`, endAt: `${iso}T${end}:00` };
}

export function handleMockRequest(endpoint: string, method: string, body: unknown, ctx: MockContext): unknown {
  const result = route(endpoint.split("?")[0].replace(/\/+$/, ""), method.toUpperCase(), body, ctx);
  return clone(result);
}

function route(path: string, method: string, body: any, ctx: MockContext): unknown {
  const data = getDb();
  const seg = path.split("/").filter(Boolean).map(decodeURIComponent); // ["api","v1",...]
  if (seg[0] !== "api" || seg[1] !== "v1") fail(404, `Noma'lum endpoint: ${path}`);
  const [resource, a, b, c] = seg.slice(2);
  const role = normalizeRole(currentAccount(ctx).role);

  // ---- groups -------------------------------------------------------------
  if (resource === "groups" && a === "all" && method === "GET") {
    let groups = data.groups;
    if (role === "teachers") {
      const me = currentAccount(ctx).edbo_id;
      groups = groups.filter((g) => g.class_teacher_edbo === me || Object.values(g.teachers).includes(me));
    }
    return { skilled_worker: groups };
  }

  // ---- schedule -------------------------------------------------------------
  if (resource === "schedule") {
    if (a === "me" && method === "GET") {
      const account = currentAccount(ctx);
      if (role === "teachers") return data.lessons.filter((l) => l.teacher_edbo === account.edbo_id).sort(byStart);
      if (role === "students") {
        const student = meStudent(ctx);
        return data.lessons.filter((l) => l.group.en === student.group.en).sort(byStart);
      }
      return [...data.lessons].sort(byStart);
    }
    if (a === "all" && method === "GET") return [...data.lessons].sort(byStart);
    if (a === "groups" && b && method === "GET") {
      const group = requireGroup(b);
      return data.lessons.filter((l) => l.group.en === group.group.en).sort(byStart);
    }
    if (a === "lessons" && !b && method === "POST") {
      requireFields(body ?? {}, ["subject", "date", "group"]);
      const group = requireGroup(body.group?.en ?? body.group);
      if (!(body.subject in group.disciplines)) fail(422, `"${body.subject}" fani ${group.group.en} guruhida yo'q`);
      const teacherEdbo = group.teachers[body.subject] ?? group.class_teacher_edbo;
      const event = body.event?.startAt ? { startAt: String(body.event.startAt).replace(/\.000Z$/, ""), endAt: String(body.event.endAt).replace(/\.000Z$/, "") } : lessonEvent(body.date);
      const lesson: DemoLesson = {
        lesson_id: `l-${Date.now().toString(36)}`,
        position: Number(body.position) || positionFromTime(event.startAt.slice(11, 16)),
        subject: body.subject,
        topic: body.topic ?? "",
        homework: body.homework ?? "",
        grade: GRADE_SYSTEM,
        date: body.date,
        classroom: body.classroom || "moodle",
        teacher: teacherPerson(teacherEdbo),
        teacher_edbo: teacherEdbo,
        group: { ...group.group },
        event,
      };
      data.lessons.push(lesson);
      persist();
      return lesson;
    }
    if (a === "lessons" && b) {
      const index = data.lessons.findIndex((l) => l.lesson_id === b);
      if (index === -1) fail(404, "Dars topilmadi");
      const lesson = data.lessons[index];
      if (role === "teachers" && lesson.teacher_edbo !== currentAccount(ctx).edbo_id) fail(403, "Bu dars sizga biriktirilmagan");
      if (method === "DELETE") {
        data.lessons.splice(index, 1);
        persist();
        return { success: true };
      }
      if (method === "PATCH" || method === "PUT") {
        const editable = ["topic", "homework", "classroom", "subject", "position", "date"] as const;
        editable.forEach((key) => body?.[key] !== undefined && ((lesson as any)[key] = body[key]));
        if (body?.event?.startAt) lesson.event = { startAt: body.event.startAt, endAt: body.event.endAt };
        else if (body?.date) lesson.event = lessonEvent(body.date, lesson.event.startAt.slice(11, 16), lesson.event.endAt.slice(11, 16));
        persist();
        return lesson;
      }
    }
  }

  // ---- teachers -------------------------------------------------------------
  if (resource === "teachers") {
    if (a === "assigned" && b && c === "disciplines" && method === "GET") {
      const group = requireGroup(b);
      if (role === "teachers") {
        const me = currentAccount(ctx).edbo_id;
        return Object.entries(group.teachers).filter(([, edbo]) => edbo === me).map(([name]) => name);
      }
      return Object.keys(group.disciplines);
    }
    if (!a && method === "POST") {
      requireFields(body ?? {}, ["first_name", "last_name", "edbo_id", "date_of_birth"]);
      const edbo = parseEdbo(body.edbo_id);
      if (findUser(edbo)) fail(409, `EDBO ID ${edbo} bilan foydalanuvchi allaqachon mavjud`);
      const teacher: DemoTeacher = {
        edbo_id: edbo,
        first_name: body.first_name,
        middle_name: body.middle_name ?? "",
        last_name: body.last_name,
        date_of_birth: body.date_of_birth,
        role: "teachers",
        disciplines: (body.disciplines ?? []).filter(Boolean),
        specialities: (body.specialities ?? []).filter(Boolean),
        branch: body.branch ?? "Toshkent — Chilonzor",
        email: body.email ?? `teacher${edbo}@kingdom.demo`,
        phone: body.phone ?? "",
      };
      data.teachers.push(teacher);
      persist();
      return teacher;
    }
  }

  // ---- students ---------------------------------------------------------------
  if (resource === "students") {
    if (a === "disciplines" && method === "GET") {
      const group = requireGroup(meStudent(ctx).group.en);
      return Object.fromEntries(Object.keys(group.disciplines).map((d) => [d, teacherPerson(group.teachers[d] ?? group.class_teacher_edbo)]));
    }
    if (a === "me" && b === "grades" && c === "all" && method === "GET") {
      const student = meStudent(ctx);
      const group = requireGroup(student.group.en);
      const mine = data.grades[String(student.edbo_id)] ?? {};
      return Object.fromEntries(Object.keys(group.disciplines).map((d) => [d, { grades: mine[d] ?? {}, grade_system: GRADE_SYSTEM }]));
    }
    if (a && b === "assesment" && c === "all") {
      const group = requireGroup(a);
      const discipline = typeof body === "string" ? body : body?.discipline;
      return data.students
        .filter((s) => s.group.en === group.group.en)
        .map((s) => {
          const all = data.grades[String(s.edbo_id)] ?? {};
          return {
            edbo_id: s.edbo_id,
            student: personOf(s),
            discipline: discipline ? { [discipline]: all[discipline] ?? {} } : all,
          };
        });
    }
    if (a && b === "assessment" && (method === "PATCH" || method === "POST" || method === "PUT")) {
      const student = data.students.find((s) => s.edbo_id === Number(a)) ?? fail(404, "O'quvchi topilmadi");
      requireFields(body ?? {}, ["subject", "grade", "date"]);
      const group = requireGroup(student.group.en);
      if (!(body.subject in group.disciplines)) fail(422, `"${body.subject}" fani o'quvchi guruhida yo'q`);
      if (role === "teachers" && group.teachers[body.subject] !== currentAccount(ctx).edbo_id) fail(403, "Bu fan sizga biriktirilmagan");
      const grade = Number(body.grade);
      if (!Number.isInteger(grade) || grade < 1 || grade > 12) fail(422, "Baho 1 dan 12 gacha bo'lishi kerak");
      if (!/^\d{2}-\d{2}-\d{4}$/.test(body.date)) fail(422, "Sana DD-MM-YYYY formatida bo'lishi kerak");
      const key = String(student.edbo_id);
      ((data.grades[key] ||= {})[body.subject] ||= {})[body.date] = grade;
      persist();
      return { success: true, edbo_id: student.edbo_id, subject: body.subject, date: body.date, grade };
    }
    if (!a && method === "POST") {
      requireFields(body ?? {}, ["first_name", "last_name", "edbo_id", "date_of_birth"]);
      const edbo = parseEdbo(body.edbo_id);
      if (findUser(edbo)) fail(409, `EDBO ID ${edbo} bilan foydalanuvchi allaqachon mavjud`);
      const groupEn = body.group?.en ?? body.group;
      const group = findGroup(String(groupEn ?? ""));
      if (!group) fail(422, `Guruh topilmadi: "${groupEn}". Mavjud guruhlar: ${data.groups.map((g) => g.group.en).join(", ")}`);
      const student: DemoStudent = {
        edbo_id: edbo,
        first_name: body.first_name,
        middle_name: body.middle_name ?? "",
        last_name: body.last_name,
        date_of_birth: body.date_of_birth,
        role: "students",
        speciality: body.speciality || group!.specialty.split(" — ")[0],
        degree: body.degree || group!.degree,
        course: Number(body.course) || group!.course,
        group: { ...group!.group },
        start_of_study: body.start_of_study || toIso(new Date()),
        complete_of_study: body.complete_of_study || "",
        class_teacher_edbo: Number(body.class_teacher_edbo) || group!.class_teacher_edbo,
        branch: group!.branch,
        course_fee: group!.course_fee,
        email: body.email ?? `student${edbo}@kingdom.demo`,
        phone: body.phone ?? "",
      };
      data.students.push(student);
      data.grades[String(edbo)] = {};
      persist();
      return student;
    }
    if (a && !b && method === "GET") {
      const group = requireGroup(a);
      return data.students.filter((s) => s.group.en === group.group.en);
    }
  }

  // ---- users ------------------------------------------------------------------
  if (resource === "users" && a) {
    if (b === "all" && method === "GET") {
      const wanted = normalizeRole(a);
      if (!wanted) fail(422, "Noma'lum rol. Mavjud rollar: students, teachers, admins");
      return allUsers().filter((u) => u.role === wanted);
    }
    const edbo = parseEdbo(a);
    const user = findUser(edbo) ?? fail(404, `EDBO ID ${edbo} bo'yicha foydalanuvchi topilmadi`);
    if (method === "GET") return user;
    if (method === "PATCH" || method === "PUT") {
      if (body?.role && normalizeRole(body.role) !== user.role) fail(422, "Demo rejimida foydalanuvchi rolini o'zgartirib bo'lmaydi");
      if (body?.edbo_id !== undefined && Number(body.edbo_id) !== edbo) {
        const next = parseEdbo(body.edbo_id);
        if (findUser(next)) fail(409, `EDBO ID ${next} band`);
        remapEdbo(edbo, next);
        user.edbo_id = next;
      }
      (["first_name", "middle_name", "last_name", "date_of_birth"] as const).forEach((key) => body?.[key] !== undefined && (user[key] = body[key]));
      if (user.role === "teachers") {
        const person = personOf(user);
        data.lessons.forEach((l) => l.teacher_edbo === user.edbo_id && (l.teacher = person));
      }
      persist();
      return user;
    }
    if (method === "DELETE") {
      if (data.accounts.some((acc) => acc.edbo_id === edbo)) fail(409, "Demo login hisobiga bog'langan foydalanuvchini o'chirib bo'lmaydi");
      if (user.role === "students") {
        data.students = data.students.filter((s) => s.edbo_id !== edbo);
        delete data.grades[String(edbo)];
        data.payments = data.payments.filter((p) => p.studentId !== edbo);
      } else if (user.role === "teachers") {
        data.teachers = data.teachers.filter((t) => t.edbo_id !== edbo);
      } else {
        data.admins = data.admins.filter((x) => x.edbo_id !== edbo);
      }
      persist();
      return { success: true };
    }
  }

  // ---- current user settings ----------------------------------------------------
  if (resource === "user" && (method === "PATCH" || method === "PUT")) {
    const account = currentAccount(ctx);
    if (a === "email") {
      const address = typeof body?.email === "string" ? body.email : body?.email?.address;
      const password = body?.password ?? body?.email?.password;
      if (!address || !/^\S+@\S+\.\S+$/.test(address)) fail(422, "Email manzili noto'g'ri");
      if (password !== account.password) fail(403, "Parol noto'g'ri");
      account.email = address;
      const user = findUser(account.edbo_id);
      if (user) user.email = address;
      persist();
      return { success: true, email: address };
    }
    if (a === "password") {
      if (body?.current_password !== account.password) fail(403, "Joriy parol noto'g'ri");
      if (!body?.new_password || String(body.new_password).length < 6) fail(422, "Yangi parol kamida 6 belgidan iborat bo'lishi kerak");
      account.password = body.new_password;
      persist();
      return { success: true };
    }
  }

  return fail(404, `Demo API bu so'rovni qo'llab-quvvatlamaydi: ${method} ${path}`);
}

function toIso(d: Date) {
  return d.toISOString().slice(0, 10);
}
