import { ProjectView } from "@/components/project-view";
import { builtInProjects } from "@/lib/project";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

// Every page is built ahead of time, so there's nothing to wait for and no placeholder to show.
export const instant = false;
export const generateStaticParams = () => builtInProjects.map(({ id }) => ({ id }));

const find = async (params: Props["params"]) => {
  const { id } = await params;
  return builtInProjects.find((project) => project.id === id);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await find(params);
  return project ? { title: project.title, description: `${project.summary} Parts, wiring map, steps and code.` } : {};
}

export default async function Page({ params }: Props) {
  const project = await find(params);
  if (!project) notFound();
  return <ProjectView project={project} />;
}
