"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarDays, ChevronRight } from "lucide-react";
import type { CalendarDay, CeChapterSummary, PlanCompareResponse } from "@/lib/api";
import { monthGrid } from "@/lib/calendar-month";
import { formatIsoDate } from "@/lib/format";

type Entry = {
  key: string;
  title: string;
  kind: "study" | "deadline" | "placement" | "social";
  href?: string;
  detail?: string;
};

const colors = {
  study: "bg-surface-container text-on-surface border-outline-variant",
  deadline: "bg-primary/10 text-primary border-primary/50",
  placement: "bg-success/10 text-success border-success/40",
  social: "bg-warning/10 text-warning border-warning/40",
};

export function MonthlyCalendar({
  days, compare, chapters, selected, today, mode, privacy, onSelect, onWeek,
}: {
  days: CalendarDay[];
  compare: PlanCompareResponse | null;
  chapters: CeChapterSummary[];
  selected: string;
  today: string;
  mode: "overall" | "ce";
  privacy: boolean;
  onSelect: (date: string) => void;
  onWeek: () => void;
}) {
  const cells = useMemo(() => monthGrid(selected), [selected]);
  const dayMap = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const chapterMap = useMemo(() => new Map(chapters.filter((ch) => ch.milestoneId).map((ch) => [ch.milestoneId!, ch])), [chapters]);
  const entries = useMemo(() => {
    const result = new Map<string, Entry[]>();
    const ceIds = new Set(days.flatMap((day) => day.items.map((item) => item.milestoneId)));
    const placementIds = new Set(days.flatMap((day) => day.placement?.milestoneIds ?? []));
    const dueMap = new Map((compare?.milestones ?? []).filter((row) =>
      row.current && !["completed", "dropped"].includes(row.status) &&
      (mode === "overall" || chapterMap.has(row.milestoneId) || ceIds.has(row.milestoneId) || row.code.startsWith("CE-")),
    ).map((row) => [row.milestoneId, row]));
    const add = (date: string, entry: Entry) => {
      const list = result.get(date) ?? [];
      const existing = list.findIndex((item) => item.key === entry.key || (item.title === entry.title && ["study", "deadline"].includes(item.kind) && ["study", "deadline"].includes(entry.kind)));
      if (existing === -1) list.push(entry);
      else if (entry.kind === "deadline") list[existing] = entry;
      result.set(date, list);
    };
    for (const day of days) {
      for (const item of day.items) {
        if (day.placement?.milestoneIds.includes(item.milestoneId)) continue;
        const ch = chapterMap.get(item.milestoneId);
        const due = dueMap.get(item.milestoneId)?.current?.dueDate === day.date;
        add(day.date, { key: item.milestoneId, title: item.title, kind: due ? "deadline" : "study", href: ch ? `/ce/chapters/${ch.id}` : undefined, detail: `${item.allocatedUnits} study units · ${item.status.replaceAll("_", " ")}` });
      }
      if (mode === "overall") {
        const problems = day.placement?.problems ?? [];
        const remaining = problems.filter((problem) => problem.status !== "completed").length;
        if (problems.length) add(day.date, { key: "placement", title: remaining ? `${remaining} DSA ${remaining === 1 ? "question" : "questions"}` : "DSA complete", kind: "placement", href: "/placement", detail: problems.map((problem) => problem.title).join(" · ") });
        for (const soc of day.socialItems) add(day.date, { key: soc.planId, title: privacy ? "Private commitment" : soc.description, kind: "social", href: "/social", detail: privacy ? undefined : soc.kind.replaceAll("_", " ") });
      }
    }
    // Deadline markers can exist with zero allocated work. Include them even if
    // the calendar's capacity response has no item on the actual due date.
    for (const row of dueMap.values()) {
      if (placementIds.has(row.milestoneId) || /^DSA[-_]/i.test(row.code)) continue;
      if (privacy && !chapterMap.has(row.milestoneId) && !row.code.startsWith("CE-") && !ceIds.has(row.milestoneId)) continue;
      const ch = chapterMap.get(row.milestoneId);
      add(row.current!.dueDate, { key: `due-${row.milestoneId}`, title: row.title, kind: "deadline", href: ch ? `/ce/chapters/${ch.id}` : undefined, detail: "Approved deadline" });
    }
    return result;
  }, [days, compare, chapterMap, mode, privacy]);

  const activeDay = dayMap.get(selected);
  const activeEntries = entries.get(selected) ?? [];
  return (
    <section aria-label="Monthly calendar" className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-on-surface-variant">
        {([["study", "Study"], ["deadline", "Deadline"], ...(mode === "overall" ? [["placement", "Placement"], ["social", "Social"]] : [])] as [Entry["kind"], string][]).map(([kind, label]) => (
          <span key={kind} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm border ${colors[kind]}`}/>{label}</span>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-outline-variant bg-surface">
        <div className="grid grid-cols-7 border-b border-outline-variant bg-surface-container/50 text-center text-xs font-medium text-on-surface-variant">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => <div key={label} className="py-3">{label}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-px bg-outline-variant/60">
          {cells.map(({ date, inMonth }) => {
            const events = inMonth ? entries.get(date) ?? [] : [];
            const capacity = dayMap.get(date);
            const isSelected = date === selected;
            const overloaded = capacity && capacity.usedUnits > capacity.capacityUnits;
            return (
              <button key={date} type="button" onClick={() => onSelect(date)} aria-pressed={isSelected} aria-current={date === today ? "date" : undefined} aria-label={`${formatIsoDate(date)}, ${events.length} events`}
                className={`relative min-w-0 min-h-[70px] sm:min-h-[118px] lg:min-h-[132px] p-1 sm:p-2 text-left flex flex-col gap-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-colors ${isSelected ? "bg-surface-container ring-1 ring-inset ring-primary" : inMonth ? "bg-surface hover:bg-surface-container/50" : "bg-surface-low text-on-surface-variant/60 hover:bg-surface-container"}`}>
                <span className="flex w-full items-center justify-between gap-1">
                  <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${date === today ? "bg-primary text-on-primary" : ""}`}>{Number(date.slice(8))}</span>
                  {inMonth && capacity && <span className={`hidden md:inline text-[10px] tabular-nums ${overloaded ? "text-error font-medium" : "text-on-surface-variant"}`}>{capacity.usedUnits}/{capacity.capacityUnits}d</span>}
                </span>
                <span className="hidden sm:flex flex-col gap-1 w-full">
                  {events.slice(0, 3).map((entry) => <span key={entry.key} title={entry.title} className={`block truncate rounded border-l-2 px-1.5 py-1 text-[11px] leading-tight ${colors[entry.kind]}`}>{entry.title}</span>)}
                  {events.length > 3 && <span className="text-[10px] text-on-surface-variant px-1">+{events.length - 3} more</span>}
                </span>
                <span className="sm:hidden flex flex-wrap gap-0.5 px-1">
                  {events.slice(0, 4).map((entry) => <span key={entry.key} className={`size-2 rounded-full border ${colors[entry.kind]}`}/>)}
                  {events.length > 4 && <span className="text-[9px] text-on-surface-variant">+{events.length - 4}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="rounded-lg border border-outline-variant bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3 mb-3">
          <div>
            <h2 className="font-display text-2xl">{formatIsoDate(selected)}</h2>
            {activeDay && <p className="mt-1 text-xs text-on-surface-variant">{activeDay.usedUnits} / {activeDay.capacityUnits} study units allocated{activeDay.usedUnits > activeDay.capacityUnits ? " · Overbooked" : ""}</p>}
          </div>
          <button type="button" onClick={onWeek} className="flex items-center gap-1.5 text-xs font-medium text-primary border border-outline-variant rounded px-3 py-2 hover:bg-surface-container">Open week <ChevronRight className="size-3.5"/></button>
        </div>
        {activeEntries.length ? <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {activeEntries.map((item) => <li key={item.key} className={`min-w-0 rounded border-l-2 p-3 ${colors[item.kind]}`}>
            <span className="text-[10px] font-medium uppercase tracking-wide">{item.kind}</span>
            {item.href ? <Link href={item.href} className="block text-sm font-medium mt-1 hover:underline">{item.title}</Link> : <p className="text-sm font-medium mt-1">{item.title}</p>}
            {item.detail && <p className="text-xs mt-1 opacity-80">{item.detail}</p>}
          </li>)}
        </ul> : <div className="flex items-center gap-2 text-sm text-on-surface-variant py-3"><CalendarDays className="size-4"/> No commitments on this date.</div>}
      </div>
    </section>
  );
}
