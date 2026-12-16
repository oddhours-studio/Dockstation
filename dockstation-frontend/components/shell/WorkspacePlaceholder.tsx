"use client";

import Link from "next/link";

export function WorkspacePlaceholder({
  title,
  phase,
  summary,
}: {
  title: string;
  phase: string;
  summary: string;
}) {
  return (
    <section className="flex flex-col gap-4 pb-8 border-b border-outline-variant">
      <span className="text-[13px] font-medium text-on-surface-variant">
        {phase} · Scheduled next
      </span>
      <h1 className="font-display text-[32px] leading-[36px] lg:text-[48px] lg:leading-[52px] tracking-[-0.25px] lg:tracking-[-0.5px] text-on-surface">
        {title}
      </h1>
      <p className="text-[16px] leading-[24px] text-on-surface-variant max-w-2xl">
        {summary}
      </p>
      <div className="pt-2">
        <Link
          href="/"
          className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] rounded bg-primary text-on-primary text-[14px] font-bold hover:opacity-95 transition-opacity"
        >
          Return to Home
        </Link>
      </div>
    </section>
  );
}
