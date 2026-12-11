"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { flushQueue } from "@/lib/offline-queue";
import { useToast } from "./toast";

export function OfflineSync() {
  const toast = useToast();
  const router = useRouter();
  useEffect(() => {
    const sync = async () => {
      const r = await flushQueue().catch(() => ({ synced: 0, failed: 0 }));
      if (r.synced) { toast(`Synced ${r.synced} offline entr${r.synced === 1 ? "y" : "ies"}.`); router.refresh(); }
      if (r.failed) toast(`${r.failed} offline entr${r.failed === 1 ? "y" : "ies"} could not be synced — open Income & expenses to review.`, "bad");
    };
    sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [toast, router]);
  return null;
}
