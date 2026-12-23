import { boards } from "@/lib/catalog";
import { builtInProjects } from "@/lib/project";

/** Every page and drawing, for keeping the whole site offline. */
export const GET = () => Response.json({
  pages: [...boards.map(({ id }) => `/catalog/${id}`), ...builtInProjects.map(({ id }) => `/build/${id}`), "/build/my-project"],
  files: boards.map(({ id }) => `/art/${id}.svg`),
});
