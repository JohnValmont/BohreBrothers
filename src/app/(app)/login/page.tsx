import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/server/auth";
import { LoginForm } from "./form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getUser()) redirect("/admin");
  const { next } = await searchParams;
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand p-12 text-brand-ink lg:flex lg:flex-col lg:justify-between">
        <div className="grain absolute inset-0 opacity-20" aria-hidden />
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-charge font-display font-bold text-ink">BB</span>
          <span className="font-display text-lg font-semibold">Bohre Brothers EV</span>
        </div>
        <div className="relative">
          <p className="font-display text-4xl font-semibold leading-tight">Sales, billing, EMI and service —<br />one place for the whole agency.</p>
          <p className="mt-4 max-w-md opacity-80">Every rupee is tracked to the paisa, every invoice number is accounted for, and every EMI reminder goes out on time.</p>
        </div>
        <p className="relative text-sm opacity-70">Authorised staff only. Activity is logged.</p>
      </div>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="font-display text-2xl font-semibold">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-ink-2">Use your staff account.</p>
          <LoginForm next={next} />
          <p className="mt-8 text-center text-sm text-ink-3"><Link href="/en" className="inline-block py-1.5 hover:text-ink">← Back to website</Link></p>
        </div>
      </main>
    </div>
  );
}
