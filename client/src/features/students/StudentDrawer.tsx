/** Quick inspection from the student list: same header and actions as the full profile, compact body. */
import { Drawer } from "@/components/kit";
import { StudentWorkspace } from "./StudentWorkspace";

export function StudentDrawer({ id, onClose }: { id: string | null; onClose: () => void; initialTab?: string }) {
  return (
    <Drawer open={!!id} onClose={onClose} wide title="O'quvchi" description="Tezkor ko'rinish">
      {id && <StudentWorkspace id={id} compact />}
    </Drawer>
  );
}
