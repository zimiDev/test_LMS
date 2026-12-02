/** Full-page student profile for complex work (tabs kept in the URL). */
import { Link } from "wouter";
import { ChevronLeft } from "lucide-react";
import { Page, useUrlState } from "@/components/kit";
import { StudentWorkspace } from "./StudentWorkspace";

import { tl } from "@/lib/i18n";
export default function StudentProfilePage({ params }: { params: { id: string } }) {
  const [s, set] = useUrlState({ tab: "overview", enroll: "" });
  return (
    <Page className="max-w-6xl gap-3">
      <Link href="/students" className="inline-flex items-center gap-1 self-start text-[13px] font-medium text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" />{tl("O'quvchilar")}</Link>
      <StudentWorkspace key={params.id} id={params.id} initialTab={s.tab} onTab={(t) => set({ tab: t })} startEnroll={s.enroll === "1"} onDialogClosed={() => set({ enroll: "" })} />
    </Page>
  );
}
