"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ScanSnapshot } from "@/lib/types";

export interface Toast {
  id: number;
  title: string;
  body: string;
  tone: "long" | "short" | "amber";
}

interface EngineApi {
  snapshot: ScanSnapshot | null;
  running: boolean;
  setRunning: (v: boolean) => void;
  speed: number;
  setSpeed: (v: number) => void;
  error: string | null;
  busy: boolean;
  newSignalTick: number;
  toasts: Toast[];
  dismiss: (id: number) => void;
  forceCycle: (cycles?: number) => Promise<void>;
}

const Ctx = createContext<EngineApi | null>(null);

export function useEngine(): EngineApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useEngine must be used inside <EngineProvider>");
  return ctx;
}

export function EngineProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(2600);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newSignalTick, setNewSignalTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(1);
  const inFlight = useRef(false);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = toastId.current++;
    setToasts((t) => [...t.slice(-3), { ...toast, id }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000);
  }, []);

  const cycle = useCallback(
    async (cycles = 1) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cycles }),
          cache: "no-store",
        });
        const json = (await res.json()) as { ok?: boolean; error?: string; snapshot?: ScanSnapshot };
        if (!res.ok || !json.ok || !json.snapshot) throw new Error(json.error ?? `scan failed (${res.status})`);
        setSnapshot(json.snapshot);
        setError(null);
        if (json.snapshot.newSignalIds.length > 0) {
          setNewSignalTick((n) => n + 1);
          for (const id of json.snapshot.newSignalIds.slice(0, 2)) {
            const action = json.snapshot.actions.find((a) => a.includes(`SIGNAL #${id}`)) ?? `Signal #${id} generated`;
            const long = action.includes("CALL");
            pushToast({
              title: `New ${long ? "CALL / BUY" : "PUT / SELL"} signal #${id}`,
              body: action.split("·").slice(2).join("·").trim() || action,
              tone: long ? "long" : "short",
            });
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "engine offline");
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    void cycle(1);
  }, [cycle]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void cycle(1), speed);
    return () => clearInterval(t);
  }, [running, speed, cycle]);

  const value = useMemo<EngineApi>(
    () => ({
      snapshot,
      running,
      setRunning,
      speed,
      setSpeed,
      error,
      busy,
      newSignalTick,
      toasts,
      dismiss,
      forceCycle: cycle,
    }),
    [snapshot, running, speed, error, busy, newSignalTick, toasts, dismiss, cycle],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
