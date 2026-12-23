import { BuildPage } from "@/components/build-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Build", description: "Projects for Arduino, ESP32, Raspberry Pi and Pico that match the parts you own, with wiring checked before you build." };

export default function Page() {
  return <BuildPage />;
}
