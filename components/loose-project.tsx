"use client";

import type { Project } from "@/lib/project";
import { readShared } from "@/lib/share";
import { useIsLoaded, useStore } from "@/lib/store";
import { FolderSearch, Link2Off } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { projectHref } from "./project-card";
import { ProjectView } from "./project-view";
import { Button, Empty, LinkButton } from "./ui";

const watchHash = (update: () => void) => {
  window.addEventListener("hashchange", update);
  window.addEventListener("popstate", update);
  return () => { window.removeEventListener("hashchange", update); window.removeEventListener("popstate", update); };
};
const useHash = () => useSyncExternalStore(watchHash, () => location.hash.slice(1), () => "");

/** A project saved in this browser. Its name is after the #, so one page serves them all, even offline. */
export function MyProject() {
  const hash = useHash();
  const projects = useStore((state) => state.projects);
  const isLoaded = useIsLoaded();
  const project = projects.find((candidate) => candidate.id === hash);
  if (project) return <ProjectView key={project.id} project={project} />;
  return isLoaded ? <Empty icon={<FolderSearch size={34} />} title="Project not found" action={<LinkButton href="/build" look="primary">See all projects</LinkButton>}>It may be saved in another browser, or you deleted it.</Empty> : null;
}

/** A project that arrived in a link. */
export function SharedProject() {
  const hash = useHash();
  const router = useRouter();
  const saveProject = useStore((state) => state.saveProject);
  const [project, setProject] = useState<Project | null | undefined>();
  useEffect(() => { void readShared(hash || location.hash.slice(1)).then(setProject); }, [hash]);
  if (project === undefined) return null;
  if (project === null) return <Empty icon={<Link2Off size={34} />} title="This link doesn't work" action={<LinkButton href="/build" look="primary">See all projects</LinkButton>}>Part of it may be missing. Ask for it again.</Empty>;
  const keep = () => {
    // A copy of its own, so it can't replace a project that's already saved.
    const own = { ...project, id: `ai-${crypto.randomUUID()}`, idea: project.idea ?? "Shared with you" };
    saveProject(own);
    router.push(projectHref(own));
  };
  return (
    <>
      <div className="no-print border-b border-mint/25 bg-mint/[0.09]"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3"><p>Someone shared this project with you.</p><Button look="primary" size="sm" onClick={keep}>Save to my projects</Button></div></div>
      <ProjectView project={{ ...project, id: "shared" }} isShared />
    </>
  );
}
