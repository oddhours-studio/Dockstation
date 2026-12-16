import { WorkspacePlaceholder } from "@/components/shell/WorkspacePlaceholder";

interface ProtectedWorkspacePageProps {
  title: string;
  phase: string;
  summary: string;
}

export function ProtectedWorkspacePage(props: ProtectedWorkspacePageProps) {
  return <WorkspacePlaceholder {...props} />;
}
