import { Empty, LinkButton } from "@/components/ui";
import { SearchX } from "lucide-react";

export default function NotFound() {
  return <Empty icon={<SearchX size={34} />} title="Page not found" action={<LinkButton href="/catalog" look="primary">Browse the catalog</LinkButton>}>The address may be wrong, or the part has a new name.</Empty>;
}
