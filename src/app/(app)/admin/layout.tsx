import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { AdminShell } from "@/components/admin/shell";
import { logout } from "../login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = await db.notification.count({ where: { readAt: null, OR: [{ userId: null }, { userId: user.id }] } });
  return <AdminShell user={{ name: user.name, role: user.role }} unread={unread} logout={logout}>{children}</AdminShell>;
}
