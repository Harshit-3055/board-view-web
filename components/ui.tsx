"use client";

import { cx } from "@/lib/cx";
import { X } from "lucide-react";
import Link from "next/link";
import { type ButtonHTMLAttributes, type ComponentProps, type ReactNode, useEffect, useId, useRef } from "react";

const looks = {
  primary: "bg-mint text-ink hover:brightness-110",
  quiet: "bg-white/[0.07] text-white border border-edge hover:bg-white/[0.12]",
  outline: "bg-mint/10 text-mint border border-mint/40 hover:bg-mint/20",
  bare: "text-mint hover:brightness-125",
};
const shape = "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98]";
const sizes = { sm: "min-h-10 px-3.5 text-sm", md: "min-h-11 px-4.5 text-[0.95rem]", lg: "min-h-13 px-6 text-base" };

type Look = { look?: keyof typeof looks; size?: keyof typeof sizes };

export function Button({ look = "quiet", size = "md", className, type = "button", ...rest }: Look & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx(shape, looks[look], look === "bare" ? "min-h-10 text-sm" : sizes[size], className)} {...rest} />;
}

export function LinkButton({ look = "quiet", size = "md", className, ...rest }: Look & ComponentProps<typeof Link>) {
  return <Link className={cx(shape, looks[look], look === "bare" ? "min-h-10 text-sm" : sizes[size], className)} {...rest} />;
}

export function OutLink({ look = "quiet", size = "md", className, ...rest }: Look & ComponentProps<"a">) {
  return <a target="_blank" rel="noreferrer" className={cx(shape, looks[look], look === "bare" ? "min-h-10 text-sm" : sizes[size], className)} {...rest} />;
}

export function IconButton({ label, className, on, ...rest }: { label: string; on?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("grid size-11 shrink-0 place-items-center rounded-full border transition active:scale-95 disabled:opacity-45", on ? "border-mint/50 bg-mint/15 text-mint" : "border-edge bg-white/[0.07] hover:bg-white/[0.13]", className)} {...rest} />
  );
}

export function Panel({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cx("rounded-card border border-edge bg-panel", className)} {...rest} />;
}

/** A window that slides up on phones. Escape and a tap outside close it. */
export function Sheet({ open, onClose, title, children, wide, actions }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    // A page that's kept in the background must not leave its window open.
    return () => { if (dialog.open) dialog.close(); };
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={heading} onClose={onClose} onClick={(event) => { if (event.target === ref.current) onClose(); }} className={cx("sheet no-print", wide && "sm:max-w-[min(60rem,94vw)]!")}>
      {open && (
        <>
          <header className="flex items-center gap-3 border-b border-edge py-3 pr-3 pl-5">
            <h2 id={heading} className="min-w-0 flex-1 truncate text-lg">{title}</h2>
            {actions}
            <IconButton label="Close" onClick={onClose}><X size={20} /></IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
        </>
      )}
    </dialog>
  );
}

export function Segments<Value extends string>({ value, options, onChange, label }: { value: Value; options: readonly Value[]; onChange: (value: Value) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full border border-edge bg-white/[0.05] p-1">
      {options.map((option) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
          className={cx("min-h-9 flex-1 rounded-full px-3 text-sm font-semibold transition", value === option ? "bg-white/[0.17] text-white" : "text-muted hover:text-white")}>
          {option}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="mat grid size-24 place-items-center rounded-full text-mint">{icon}</div>
      <h2 className="mt-1 text-xl">{title}</h2>
      <p className="text-muted">{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Warning({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">{children}</p>;
}
