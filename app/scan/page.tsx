import { ScanPage } from "@/components/scan/scan-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Scan", description: "Identify an Arduino, Raspberry Pi, ESP32, sensor or module with your camera or a photo. Pictures never leave your device." };

export default function Page() {
  return <ScanPage />;
}
