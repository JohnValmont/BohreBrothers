"use client";

import { createContext, useCallback, useContext, useState } from "react";

type Toast = { id: number; text: string; tone: "good" | "bad" };
const Ctx = createContext<(text: string, tone?: "good" | "bad") => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "good" | "bad" = "good") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} role={t.tone === "bad" ? "alert" : "status"} className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${t.tone === "good" ? "bg-ink text-bg" : "bg-bad text-white"}`}>{t.text}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
