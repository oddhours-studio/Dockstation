import { Suspense } from "react";
import { CeChapterDetailView } from "@/components/ce/CeChapterDetailView";

async function CeChapterDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CeChapterDetailView chapterId={id} />;
}

export default function CeChapterDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <CeChapterDetailLoader params={params} />
    </Suspense>
  );
}
