import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { Table2, Users, UserPlus, GraduationCap, BookOpen, Calendar } from "lucide-react";
import { DEMO_BRANCHES } from "@/lib/demo-data";

export default function Home() {
  const totals = DEMO_BRANCHES.reduce(
    (acc, branch) => ({
      students: acc.students + branch.activeStudents,
      revenue: acc.revenue + branch.revenue,
      expenses: acc.expenses + branch.expenses,
      debt: acc.debt + branch.debt,
    }),
    { students: 0, revenue: 0, expenses: 0, debt: 0 },
  );
  const money = (value: number) => `${new Intl.NumberFormat("uz-UZ").format(value)} so'm`;
  const features = [
    {
      title: "Розклад",
      description: "Управління розкладом занять та оцінками студентів будь-якої групи",
      icon: Calendar,
      link: "/schedule",
    },
    {
      title: "Електронні відомості",
      description: "Перегляд та управління електронними відомостями з можливістю сортування за групами",
      icon: Table2,
      link: "/spreadsheet",
    },
    {
      title: "Користувачі",
      description: "Пошук, редагування та видалення користувачів системи",
      icon: Users,
      link: "/users",
    },
    {
      title: "Студенти",
      description: "Створення та управління записами студентів",
      icon: GraduationCap,
      link: "/students",
    },
    {
      title: "Викладачі",
      description: "Створення та управління записами викладачів",
      icon: BookOpen,
      link: "/teachers",
    },
  ];

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeInOut" }}
        className="mb-8"
      >
        <h1 className="text-4xl md:text-5xl font-bold mb-4">Головна сторінка</h1>
        <p className="text-lg text-muted-foreground">
          Виберіть функцію для роботи з системою
        </p>
      </motion.div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-8">
        {[
          ["Faol o'quvchilar", totals.students.toString()],
          ["Tushum", money(totals.revenue)],
          ["Xarajat", money(totals.expenses)],
          ["Qarzdorlik", money(totals.debt)],
        ].map(([label, value]) => (
          <Card key={label} className="border-primary/15">
            <CardHeader className="pb-2">
              <CardDescription>{label}</CardDescription>
              <CardTitle className="text-2xl">{value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Filiallar bo'yicha noyabr natijasi</CardTitle>
          <CardDescription>Kingdom ERP pilotidagi uch filialning demo ko'rsatkichlari</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {DEMO_BRANCHES.map((branch) => (
            <div key={branch.id} className="rounded-lg border p-4 space-y-1">
              <div className="font-semibold">{branch.name}</div>
              <div className="text-sm text-muted-foreground">{branch.activeStudents} faol o'quvchi</div>
              <div className="text-sm">Tushum: {money(branch.revenue)}</div>
              <div className="text-sm">Qarzdorlik: {money(branch.debt)}</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {features.map((feature, index) => (
          <motion.div
            key={feature.link}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: index * 0.1, ease: "easeInOut" }}
            whileHover={{ scale: 1.02, y: -4, transition: { duration: 0.3, ease: "easeInOut" } }}
          >
            <Card className="h-full hover:shadow-xl dark:hover:shadow-primary/5 transition-all duration-300 border-border/50 dark:border-border hover:border-primary/20">
              <CardHeader>
                <div className="w-12 h-12 rounded-lg flex items-center justify-center mb-4 bg-primary/10 text-primary">
                  <feature.icon className="w-6 h-6" />
                </div>
                <CardTitle className="text-2xl">{feature.title}</CardTitle>
                <CardDescription className="text-base">{feature.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link href={feature.link}>
                  <Button className="w-full">Відкрити</Button>
                </Link>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
