import { Link } from "wouter";
import { BookOpen, Calendar, GraduationCap, Settings, Table2, Users } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { StudentLayoutUz, TeacherLayoutUz } from "@/components/RoleLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DEMO_ASSESSMENTS, DEMO_GROUPS, DEMO_STUDENTS } from "@/lib/demo-data";

const cards = [
  { title: "Fanlarim", text: "Baholar va o'zlashtirish holatini ko'ring.", icon: BookOpen, link: "/student/lessons" },
  { title: "Dars jadvali", text: "Yaqin darslaringiz vaqtini ko'ring.", icon: Calendar, link: "/student/schedule" },
  { title: "Sozlamalar", text: "Profil sozlamalarini boshqaring.", icon: Settings, link: "/student/settings" },
];

export function StudentHomeUz() { return <StudentLayoutUz><Landing title="Xush kelibsiz!" description="O'quv jarayoningizni shu yerdan kuzating." cards={cards} /></StudentLayoutUz>; }
export function TeacherHomeUz() { return <TeacherLayoutUz><Landing title="Xush kelibsiz!" description="Guruhlar, jadval va baholashni boshqaring." cards={[{ title: "Dars jadvali", text: "Sizga biriktirilgan darslarni ko'ring.", icon: Calendar, link: "/teacher/schedule" }, { title: "Baholash", text: "Guruh o'quvchilarining baholarini kiriting.", icon: Table2, link: "/teacher/grades" }, { title: "Sozlamalar", text: "Profil sozlamalarini boshqaring.", icon: Settings, link: "/teacher/settings" }]} /></TeacherLayoutUz>; }

function Landing({ title, description, cards: items }: { title: string; description: string; cards: typeof cards }) { return <div className="container mx-auto max-w-6xl px-4 py-8"><h1 className="text-3xl font-bold">{title}</h1><p className="mt-2 text-muted-foreground">{description}</p><div className="mt-8 grid gap-5 md:grid-cols-3">{items.map((item) => <Card key={item.link}><CardHeader><item.icon className="mb-3 h-7 w-7 text-primary" /><CardTitle>{item.title}</CardTitle><CardDescription>{item.text}</CardDescription></CardHeader><CardContent><Link href={item.link}><Button className="w-full">Ochish</Button></Link></CardContent></Card>)}</div></div>; }

export function StudentLessonsUz() {
  const current = DEMO_ASSESSMENTS[0];
  return <StudentLayoutUz><div className="container mx-auto max-w-5xl px-4 py-8"><h1 className="text-3xl font-bold">Fanlarim va baholarim</h1><p className="mt-2 text-muted-foreground">Aziz Saidov — Ingliz tili A1 guruhi</p><div className="mt-7 grid gap-5 md:grid-cols-2">{Object.entries(current.discipline).map(([subject, grades]) => { const values = Object.values(grades); const average = values.reduce((sum, grade) => sum + grade, 0) / values.length; return <Card key={subject}><CardHeader><CardTitle>{subject}</CardTitle><CardDescription>Ustoz: Dilnoza Karimova</CardDescription></CardHeader><CardContent><div className="mb-4 text-3xl font-bold text-primary">{average.toFixed(1)} <span className="text-base text-muted-foreground">/ 12</span></div><div className="flex flex-wrap gap-2">{Object.entries(grades).map(([date, grade]) => <Badge key={date} variant="secondary">{date}: {grade}</Badge>)}</div></CardContent></Card>})}</div></div></StudentLayoutUz>;
}

export function TeacherGradesUz() {
  const students = DEMO_ASSESSMENTS;
  const dates = ["05-11-2026", "12-11-2026", "19-11-2026", "26-11-2026"];
  return <TeacherLayoutUz><div className="container mx-auto max-w-6xl px-4 py-8"><h1 className="text-3xl font-bold">Baholash</h1><p className="mt-2 text-muted-foreground">Ingliz tili A1 guruhi — Ingliz tili</p><Card className="mt-7"><CardContent className="overflow-x-auto pt-6"><Table><TableHeader><TableRow><TableHead>O'quvchi</TableHead>{dates.map((date) => <TableHead key={date}>{date}</TableHead>)}<TableHead>O'rtacha</TableHead></TableRow></TableHeader><TableBody>{students.map((item) => { const grades = item.discipline["Ingliz tili"]; const values = Object.values(grades); const average = values.reduce((sum, value) => sum + value, 0) / values.length; return <TableRow key={item.edbo_id}><TableCell className="font-medium">{item.student.last_name} {item.student.first_name}</TableCell>{dates.map((date) => <TableCell key={date}>{grades[date] || "—"}</TableCell>)}<TableCell>{average.toFixed(1)}</TableCell></TableRow>})}</TableBody></Table></CardContent></Card></div></TeacherLayoutUz>;
}

export function StudentsUz() { return <AdminLayout><div className="container mx-auto max-w-7xl px-4 py-8"><h1 className="text-3xl font-bold">O'quvchilar</h1><p className="mt-2 text-muted-foreground">Kurs va guruhga biriktirilgan o'quvchilar ro'yxati.</p><StudentTable /></div></AdminLayout>; }
function StudentTable() { return <Card className="mt-7"><CardContent className="overflow-x-auto pt-6"><Table><TableHeader><TableRow><TableHead>O'quvchi</TableHead><TableHead>Filial</TableHead><TableHead>Kurs</TableHead><TableHead>Guruh</TableHead><TableHead>Holat</TableHead></TableRow></TableHeader><TableBody>{DEMO_STUDENTS.map((student) => <TableRow key={student.edbo_id}><TableCell className="font-medium">{student.last_name} {student.first_name}</TableCell><TableCell>{student.branch}</TableCell><TableCell>{student.speciality}</TableCell><TableCell>{student.group.en}</TableCell><TableCell><Badge>Faol</Badge></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>; }

export function TeachersUz() { const teachers = ["Dilnoza Karimova — Ingliz tili", "Jasur Rahimov — Python asoslari", "Malika Usmonova — Matematika"]; return <AdminLayout><div className="container mx-auto max-w-5xl px-4 py-8"><h1 className="text-3xl font-bold">Ustozlar</h1><div className="mt-7 grid gap-4 md:grid-cols-3">{teachers.map((teacher) => <Card key={teacher}><CardHeader><BookOpen className="mb-2 h-6 w-6 text-primary" /><CardTitle className="text-lg">{teacher.split(" — ")[0]}</CardTitle><CardDescription>{teacher.split(" — ")[1]}</CardDescription></CardHeader></Card>)}</div></div></AdminLayout>; }

export function SpreadsheetUz() { return <AdminLayout><div className="container mx-auto max-w-7xl px-4 py-8"><h1 className="text-3xl font-bold">Baholar jadvali</h1><p className="mt-2 text-muted-foreground">Guruh: {DEMO_GROUPS.skilled_worker[0].group.ua}</p><StudentTable /></div></AdminLayout>; }
export function UsersUz() { return <AdminLayout><div className="container mx-auto max-w-5xl px-4 py-8"><h1 className="text-3xl font-bold">Foydalanuvchilar</h1><div className="mt-7 grid gap-4 md:grid-cols-3">{[["admin.demo", "Administrator"], ["teacher.demo", "Ustoz"], ["student.demo", "O'quvchi"]].map(([user, role]) => <Card key={user}><CardHeader><Users className="mb-2 h-6 w-6 text-primary" /><CardTitle className="text-lg">{user}</CardTitle><CardDescription>{role}</CardDescription></CardHeader></Card>)}</div></div></AdminLayout>; }
export function SettingsUz({ role = "admin" }: { role?: "admin" | "student" | "teacher" }) { const Layout = role === "admin" ? AdminLayout : role === "student" ? StudentLayoutUz : TeacherLayoutUz; return <Layout><div className="container mx-auto max-w-3xl px-4 py-8"><h1 className="text-3xl font-bold">Sozlamalar</h1><Card className="mt-7"><CardHeader><CardTitle>Demo rejim</CardTitle><CardDescription>Bu interfeys frontend demo rejimida ishlaydi. Ma'lumotlar faqat shu brauzerda saqlanadi.</CardDescription></CardHeader></Card></div></Layout>; }
