import { DrawerDemo, MistakeDemo, PinDemo } from "@/components/home";
import { LinkButton } from "@/components/ui";
import { boards } from "@/lib/catalog";
import { builtInProjects } from "@/lib/project";
import { ScanLine } from "lucide-react";

const FACTS = [
  ["Your camera stays private", "Parts are recognized in your browser. Pictures are never uploaded, and nobody needs an account."],
  ["It works without a connection", "After your first visit, the scanner, the catalog and the built-in projects open offline."],
  ["Plug the board in", "On a computer, run code on a Raspberry Pi Pico and read any board's messages right on the project page."],
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl space-y-24 px-5 pt-10 sm:space-y-32 lg:pt-16">
      <section className="grid items-center gap-10 lg:grid-cols-[1fr_1.25fr] lg:gap-14">
        <div className="space-y-7">
          <h1 className="text-[clamp(2.7rem,6.4vw,4.4rem)] leading-[1.02]">Find out what&apos;s in your parts box</h1>
          <p className="max-w-md text-lg leading-relaxed text-soft">Point your camera at a board, sensor or module. Board View names it, labels its pins and shows what you can build with the parts you own.</p>
          <div className="flex flex-wrap gap-3">
            <LinkButton look="primary" size="lg" href="/scan"><ScanLine size={20} />Start scanning</LinkButton>
            <LinkButton size="lg" href="/catalog">Browse {boards.length} parts</LinkButton>
          </div>
        </div>
        <PinDemo />
      </section>
      <section className="space-y-9">
        <div className="max-w-2xl space-y-3"><h2 className="text-3xl sm:text-5xl">What can you build tonight?</h2><p className="text-lg text-soft">Tap what&apos;s in your drawer. {builtInProjects.length} projects come with a wiring map, steps and code, and Gemini can plan any other idea.</p></div>
        <DrawerDemo />
      </section>
      <section className="space-y-9">
        <div className="max-w-2xl space-y-3"><h2 className="text-3xl sm:text-5xl">It finds the wire you got wrong</h2><p className="text-lg text-soft">Every project is checked against the real limits of each part, and against its own code. Try breaking this one.</p></div>
        <MistakeDemo />
      </section>
      <section className="grid gap-x-12 gap-y-8 border-t border-edge pt-12 sm:grid-cols-3">
        {FACTS.map(([title, text]) => <div key={title} className="space-y-2"><h2 className="text-xl">{title}</h2><p className="text-muted">{text}</p></div>)}
      </section>
    </div>
  );
}
