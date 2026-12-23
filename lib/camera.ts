"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraState = "off" | "starting" | "on" | "denied" | "missing" | "busy";
type Extra = { torch?: boolean };

const STORED = "board-view-camera";

/** The rear camera, its light and the choice of lenses. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("off");
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [light, setLight] = useState<"none" | "off" | "on">("none");

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setState("off");
    setLight("none");
  }, []);

  const start = useCallback(async (chosen?: string) => {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) return setState("missing");
    setState("starting");
    const wanted = chosen ?? localStorage.getItem(STORED) ?? undefined;
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    const open = (device?: string) => navigator.mediaDevices.getUserMedia({ audio: false, video: device ? { deviceId: { exact: device }, ...size } : { facingMode: { ideal: "environment" }, ...size } });
    try {
      let media = await open(wanted).catch((error: DOMException) => {
        // A remembered camera may be unplugged.
        if (wanted && error.name === "OverconstrainedError") return open();
        throw error;
      });
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput");
      const rear = all.filter((device) => !/front|user/i.test(device.label));
      // These iPhone cameras switch to the close-up lens by themselves.
      const best = wanted ? undefined : rear.find((device) => /triple|dual wide/i.test(device.label));
      if (best && best.deviceId !== media.getVideoTracks()[0].getSettings().deviceId) {
        media.getTracks().forEach((track) => track.stop());
        media = await open(best.deviceId).catch(() => open());
      }
      if (chosen) localStorage.setItem(STORED, chosen);
      const [track] = media.getVideoTracks();
      if (!video.current) return media.getTracks().forEach((item) => item.stop());
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play().catch(() => {});
      track.addEventListener("ended", () => { if (stream.current === media) setState("busy"); });
      setCameras(rear.length ? rear : all);
      setLight((track.getCapabilities?.() as Extra | undefined)?.torch ? "off" : "none");
      setState("on");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "busy");
    }
  }, [stop]);

  const toggleLight = useCallback(async () => {
    const [track] = stream.current?.getVideoTracks() ?? [];
    const next = light !== "on";
    try {
      await track?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setLight(next ? "on" : "off");
    } catch { setLight("none"); }
  }, [light]);

  // Leaving the page turns the camera off.
  useEffect(() => stop, [stop]);
  return { video, state, cameras, light, start, stop, toggleLight };
}
