import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Privacy and credits" };

const A = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="text-mint underline underline-offset-4">{children}</a>;

export default function Page() {
  return (
    <article className="mx-auto max-w-2xl space-y-10 px-5 pt-10 text-soft [&_h2]:text-2xl [&_h2]:text-white [&_li]:leading-relaxed [&_section]:space-y-3 [&_ul]:space-y-2.5">
      <h1 className="text-4xl text-white sm:text-5xl">Privacy and credits</h1>
      <section>
        <h2>What stays with you</h2>
        <ul>
          <li>The camera picture and your photos are analyzed in your browser. They&apos;re never uploaded.</li>
          <li>My Parts, saved parts, projects, progress and test photos are kept in this browser. Clearing its data removes them.</li>
          <li>A shared project is stored inside its link, not on a server.</li>
          <li>There are no accounts, ads or trackers.</li>
        </ul>
      </section>
      <section>
        <h2>What&apos;s sent to Google</h2>
        <p>Only when you ask Gemini something: your words, your parts list, the project you ask about and, if a board is connected over USB, its last messages. Google may use this to improve its products, and people may read it. Google requires you to be 18 or older. Requests go through this site&apos;s server, which counts them by internet address for a day to limit misuse.</p>
      </section>
      <section>
        <h2>Check before you connect power</h2>
        <p>The scanner can be wrong, pin order varies between makers, and AI makes mistakes. The wiring checker finds many problems but not all of them. Always compare each pin with the print on your own part, and stay away from mains voltage.</p>
      </section>
      <section>
        <h2>Credits</h2>
        <ul>
          <li>Part recognition: IoT Component Recognizer v1 by Shreya Singh, trained with <A href="https://github.com/ultralytics/ultralytics">Ultralytics YOLO11</A> (AGPL-3.0). Training photos include <A href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12149570/">IoTKITs</A> (CC BY 4.0), Microcontroller Boards Damage Detection and public Roboflow Universe datasets.</li>
          <li>Reading printed names: <A href="https://github.com/PaddlePaddle/PaddleOCR">PaddleOCR</A> (Apache 2.0). Running models in the browser: <A href="https://onnxruntime.ai">ONNX Runtime</A> (MIT).</li>
          <li>Pinout documents by <A href="https://docs.arduino.cc/">Arduino</A>, CC BY-SA 4.0. Header maps from <A href="https://www.raspberrypi.com/documentation/">Raspberry Pi</A> and <A href="https://docs.espressif.com/">Espressif</A> documentation.</li>
          <li>Simulator files are for <A href="https://wokwi.com">Wokwi</A>, which isn&apos;t connected with Board View.</li>
          <li id="photos">Photo credits are beside each photo.</li>
        </ul>
      </section>
    </article>
  );
}
