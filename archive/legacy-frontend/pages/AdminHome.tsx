import { useMemo } from "react";
import { Link } from "wouter";
import { BookOpen, Calendar, GraduationCap, ReceiptText, Table2, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getMockGroups, getMockLessons, getMockPayments, getMockStudents } from "@/lib/mock-db";

const money = (value: number) => `${new Intl.NumberFormat("uz-UZ").format(value)} so'm`;

export default function AdminHome() {
  const stats = useMemo(() => {
    const students = getMockStudents();
    const payments = getMockPayments();
    const today = new Date().toDateString();
    const billed = students.reduce((sum, s) => sum + s.course_fee, 0);
    const paid = payments.reduce((sum, p) => sum + p.amount, 0);
    return {
      students: students.length,
      groups: getMockGroups().length,
      todaysLessons: getMockLessons().filter((lesson) => new Date(lesson.event.startAt).toDateString() === today).length,
      debt: Math.max(0, billed - paid),
    };
  }, []);
  const features = [
    { title: "Dars jadvali", description: "Guruhlar uchun dars vaqtini, mavzuni va xonani boshqaring.", icon: Calendar, link: "/schedule" },
    { title: "O'quvchilar", description: "O'quvchini kurs va guruhga biriktiring.", icon: GraduationCap, link: "/students" },
    { title: "To'lovlar", description: "O'quvchi to'lovini kiriting va kurs qoldig'ini kuzating.", icon: ReceiptText, link: "/payments" },
    { title: "Baholar jadvali", description: "Guruhlar kesimida baholarni ko'ring va eksport qiling.", icon: Table2, link: "/spreadsheet" },
    { title: "Ustozlar", description: "Ustoz ma'lumotlari va fanlarini boshqaring.", icon: BookOpen, link: "/teachers" },
    { title: "Foydalanuvchilar", description: "Tizim foydalanuvchilarini qidiring va boshqaring.", icon: Users, link: "/users" },
  ];

  return <div className="container mx-auto max-w-7xl px-4 py-8">
    <div className="mb-8"><h1 className="text-4xl font-bold">Bosh sahifa</h1><p className="mt-2 text-muted-foreground">O'quv jarayoni va o'quvchi to'lovlarini bir joydan boshqaring.</p></div>
    <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card><CardHeader className="pb-2"><CardDescription>Faol o'quvchilar</CardDescription><CardTitle className="text-3xl">{stats.students}</CardTitle></CardHeader></Card>
      <Card><CardHeader className="pb-2"><CardDescription>Faol guruhlar</CardDescription><CardTitle className="text-3xl">{stats.groups}</CardTitle></CardHeader></Card>
      <Card><CardHeader className="pb-2"><CardDescription>Bugungi darslar</CardDescription><CardTitle className="text-3xl">{stats.todaysLessons}</CardTitle></CardHeader></Card>
      <Card><CardHeader className="pb-2"><CardDescription>Umumiy qarzdorlik</CardDescription><CardTitle className="text-2xl text-destructive">{money(stats.debt)}</CardTitle></CardHeader></Card>
    </div>
    <div className="grid gap-6 md:grid-cols-2">{features.map((feature) => <Card key={feature.link} className="transition-shadow hover:shadow-lg"><CardHeader><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary"><feature.icon className="h-6 w-6" /></div><CardTitle>{feature.title}</CardTitle><CardDescription>{feature.description}</CardDescription></CardHeader><CardContent><Link href={feature.link}><Button className="w-full">Ochish</Button></Link></CardContent></Card>)}</div>
  </div>;
}
