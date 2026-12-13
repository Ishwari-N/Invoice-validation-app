import { Workspace } from "@/components/workspace";
import { geminiApiKey } from "@/lib/gemini-config";

export const dynamic = "force-dynamic";

export default function Home() {
  return <Workspace geminiAvailable={Boolean(geminiApiKey())} />;
}
