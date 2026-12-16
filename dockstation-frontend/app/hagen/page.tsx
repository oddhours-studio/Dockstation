import "./hagen.css";
import { Suspense } from "react";
import { HagenBriefingView } from "@/components/hagen/HagenBriefingView";

export default function HagenPage() {
  return (
    <Suspense fallback={null}>
      <HagenBriefingView />
    </Suspense>
  );
}
