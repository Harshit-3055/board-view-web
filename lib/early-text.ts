"use client";

import { type RefObject, useEffect, useEffectEvent, useRef } from "react";

/** On a slow connection someone can type before the page is ready to listen. This picks up what's already in the box. */
export function useEarlyText<Box extends HTMLInputElement | HTMLTextAreaElement>(value: string, onChange: (text: string) => void): RefObject<Box | null> {
  const box = useRef<Box>(null);
  const catchUp = useEffectEvent(() => {
    const typed = box.current?.value;
    if (typed && typed !== value) onChange(typed);
  });
  useEffect(() => catchUp(), []);
  return box;
}
