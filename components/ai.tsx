"use client";

import { cx } from "@/lib/cx";
import { usePlanner } from "@/lib/ai";
import { useEarlyText } from "@/lib/early-text";
import { useStore } from "@/lib/store";
import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { projectHref } from "./project-card";
import { Button, Sheet } from "./ui";

/** A text box that sends with Return, as in a chat. */
export function AskBox({ value, onChange, onSend, placeholder, label, disabled }: { value: string; onChange: (text: string) => void; onSend: (text: string) => void; placeholder: string; label: string; disabled?: boolean }) {
  const isEmpty = !value.trim(), box = useEarlyText<HTMLTextAreaElement>(value, onChange);
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!isEmpty && !disabled) onSend(value.trim());
  };
  return (
    <form onSubmit={send} className="flex items-end gap-2 rounded-[1.6rem] border border-edge bg-black/35 pl-5 focus-within:border-mint/70">
      <textarea ref={box} rows={1} value={value} maxLength={400} aria-label={label} placeholder={placeholder} enterKeyHint="send" onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event); }}
        className="field-sizing-content max-h-40 min-h-13 w-full resize-none bg-transparent py-3.5 text-base outline-none placeholder:text-muted" />
      <button type="submit" disabled={isEmpty || disabled} aria-label="Send" className={cx("m-1.5 grid size-10 shrink-0 place-items-center rounded-full transition", isEmpty || disabled ? "bg-white/10 text-muted" : "bg-mint text-ink hover:brightness-110")}><ArrowUp size={20} strokeWidth={2.6} /></button>
    </form>
  );
}

/** Asks for the 18+ confirmation, and an access code if this site needs one, before the first question. */
export function useAiGate() {
  const isAdult = useStore((state) => state.isAdult);
  const [waiting, setWaiting] = useState<{ run: () => void; needsCode: boolean } | null>(null);
  const ask = (run: () => void, needsCode = false) => {
    if (isAdult && !needsCode) run();
    else setWaiting({ run, needsCode });
  };
  const gate: ReactNode = <Gate waiting={waiting} onClose={() => setWaiting(null)} />;
  return { ask, gate };
}

function Gate({ waiting, onClose }: { waiting: { run: () => void; needsCode: boolean } | null; onClose: () => void }) {
  const { isAdult, accessCode, confirmAdult, setAccessCode } = useStore();
  const [agreed, setAgreed] = useState(isAdult);
  const [code, setCode] = useState(accessCode);
  const go = (event: FormEvent) => {
    event.preventDefault();
    if (!agreed && !isAdult) return;
    confirmAdult();
    setAccessCode(code.trim());
    onClose();
    // The new answers have to be saved before the request reads them.
    setTimeout(() => waiting?.run(), 0);
  };
  return (
    <Sheet open={waiting !== null} onClose={onClose} title="Before you ask Gemini">
      <form onSubmit={go} className="space-y-5">
        <ul className="space-y-3 text-soft">
          <li>Your words, your parts list and any project you ask about go to Google. Photos never do.</li>
          <li>Google may use what you type to improve its products, and people may read it. Leave out personal details.</li>
          <li>AI can be wrong. Board View checks the wiring, but compare every pin with your own parts.</li>
        </ul>
        {!isAdult && (
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-edge bg-panel p-4 font-semibold">
            <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="size-5 accent-mint" />I&apos;m 18 or older
          </label>
        )}
        {waiting?.needsCode && (
          <label className="block space-y-2 text-sm font-semibold">Access code
            <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" className="block min-h-12 w-full rounded-2xl border border-edge bg-panel px-4 text-base font-normal outline-none focus:border-mint/60" />
          </label>
        )}
        <Button type="submit" look="primary" size="lg" className="w-full" disabled={!agreed && !isAdult}>Continue</Button>
      </form>
    </Sheet>
  );
}

/** Signals moving along wires while the AI is working. */
export function Working({ text, onCancel }: { text: string; onCancel: () => void }) {
  return (
    <div role="status" className="rounded-card border border-edge bg-panel p-5">
      <svg viewBox="0 0 320 62" preserveAspectRatio="none" className="h-16 w-full" fill="none" strokeLinecap="round" aria-hidden>
        {[["#ff6560", "M0 8C128 26 192 36 320 54"], ["#ffcc4d", "M0 23C128 6 192 56 320 39"], ["#6bf8ad", "M0 39C128 56 192 6 320 23"], ["#59b8ff", "M0 54C128 36 192 26 320 8"]].map(([color, path], i) => (
          <g key={color} stroke={color}><path d={path} strokeWidth="2.4" opacity="0.28" /><path d={path} strokeWidth="3.4" strokeDasharray="70 190" style={{ animation: `travel ${1.6 + i * 0.25}s linear infinite`, animationDelay: `${-i * 0.45}s` }} /></g>
        ))}
      </svg>
      <div className="mt-3 flex items-center justify-between gap-4"><p className="font-semibold">{text}…</p><Button look="bare" className="text-muted!" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}

/** Tells someone on another page that their plan is ready. */
export function PlanReady() {
  const { finished, open } = usePlanner();
  const path = usePathname();
  if (!finished || path.startsWith("/build")) return null;
  return (
    <div role="status" className="appear no-print fixed inset-x-4 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-mint/40 bg-raised p-3 pl-5 shadow-2xl md:bottom-6">
      <p className="min-w-0 flex-1 truncate"><strong>{finished.title}</strong> is ready</p>
      <Link href={projectHref(finished)} onClick={open} className="rounded-full bg-mint px-4 py-2 text-sm font-semibold text-ink">Open</Link>
      <button type="button" onClick={open} className="px-2 py-2 text-sm text-muted">Later</button>
    </div>
  );
}
