import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { TeacherLayoutUz } from "@/components/RoleLayout";
import { Timetable, TimetableLoading, isInScheduleWindow, type TimetableLesson } from "@/components/Timetable";
import { apiFetch } from "@/lib/api";

export default function TeacherScheduleUz() {
  const { data = [], isLoading } = useQuery<TimetableLesson[]>({
    queryKey: ["teacher-schedule"],
    queryFn: () => apiFetch<TimetableLesson[]>("/api/v1/schedule/me"),
  });
  const lessons = useMemo(() => data.filter(isInScheduleWindow), [data]);
  return <TeacherLayoutUz><div className="container mx-auto max-w-5xl px-4 py-8"><div className="mb-7 flex items-start justify-between"><div><h1 className="text-3xl font-bold">Mening dars jadvalim</h1><p className="mt-1 text-muted-foreground">Sizga biriktirilgan guruhlar darslari (joriy va keyingi ikki hafta).</p></div><CalendarDays className="h-9 w-9 text-primary" /></div>{isLoading ? <TimetableLoading /> : <Timetable lessons={lessons} />}</div></TeacherLayoutUz>;
}
