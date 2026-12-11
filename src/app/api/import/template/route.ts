import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can, type Permission } from "@/lib/rbac";
import { IMPORT_TYPES, type ImportType } from "@/lib/server/import";
import { buildWorkbook, fileResponse } from "@/lib/server/export";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const type = req.nextUrl.searchParams.get("type") as ImportType;
  const spec = IMPORT_TYPES[type];
  if (!spec) return NextResponse.json({ error: "Unknown type" }, { status: 404 });
  if (!can(user.role, spec.perm as Permission)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const cols = spec.columns.map((c) => ({ key: c, label: c, width: 18 }));
  const buf = await buildWorkbook([{ name: spec.label, columns: cols, rows: [Object.fromEntries(spec.columns.map((c, i) => [c, spec.example[i]]))] }]);
  return fileResponse(buf, `import-${type}-template.xlsx`, "xlsx");
}
