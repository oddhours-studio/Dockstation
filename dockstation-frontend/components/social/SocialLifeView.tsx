"use client";

import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
} from "lucide-react";
import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { SocialInteractionPanel } from "@/components/social/SocialInteractionPanel";
import { SocialPersonJournal } from "@/components/social/SocialPersonJournal";
import {
  ApiError,
  createSocialPerson,
  getCalendar,
  getSocialPeople,
  getSocialPeopleByWeek,
  getSocialPersonDetail,
  getWeeklyReview,
  type CalendarResponse,
  type SocialPeopleByWeekResponse,
  type SocialPersonDetailResponse,
  type SocialPersonRecord,
  type SocialPlanKind,
} from "@/lib/api";
import {
  addDaysIso,
  formatIsoDate,
  getMondayOfWeekIso,
  getTodayKolkataIso,
} from "@/lib/format";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

function kindBadgeLabel(kind: SocialPlanKind): string {
  switch (kind) {
    case "waiting_reply":
      return "waiting reply";
    default:
      return kind;
  }
}

export function SocialLifeView() {
  const { markExpired } = useAuth();
  const [privacy, setPrivacy] = useState(false);
  const [weekStart, setWeekStart] = useState(() =>
    getMondayOfWeekIso(getTodayKolkataIso()),
  );
  const [asOfDate, setAsOfDate] = useState(() => getTodayKolkataIso());

  const [people, setPeople] = useState<SocialPersonRecord[]>([]);
  const [board, setBoard] = useState<SocialPeopleByWeekResponse | null>(null);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] =
    useState<SocialPersonDetailResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRefreshTick, setDetailRefreshTick] = useState(0);
  const [actionsOnly, setActionsOnly] = useState(false);

  const [addPersonOpen, setAddPersonOpen] = useState(false);
  const [newPersonName, setNewPersonName] = useState("");
  const [addingPerson, setAddingPerson] = useState(false);

  const [logOpen, setLogOpen] = useState(false);
  const logTriggerRef = useRef<HTMLButtonElement>(null);

  // Phone navigation state (Week vs People + selected day + journal view)
  const [mobileTab, setMobileTab] = useState<"week" | "people">("week");
  const [mobileDay, setMobileDay] = useState(() => getTodayKolkataIso());
  const [mobileJournalOpen, setMobileJournalOpen] = useState(false);
  const [peopleSearch, setPeopleSearch] = useState("");
  const [savedScrollY, setSavedScrollY] = useState(0);

  const requestSeqRef = useRef(0);
  const privacyRef = useRef(privacy);
  useEffect(() => {
    privacyRef.current = privacy;
  }, [privacy]);

  const weekEnd = useMemo(() => addDaysIso(weekStart, 6), [weekStart]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i)),
    [weekStart],
  );

  const loadSocial = useCallback(
    async (options?: {
      silent?: boolean;
      privacyFlag?: boolean;
      targetPersonId?: string | null;
      fromOverride?: string;
    }) => {
      const silent = options?.silent ?? false;
      const priv = options?.privacyFlag ?? privacy;
      const from = options?.fromOverride ?? weekStart;
      const to = addDaysIso(from, 6);
      const seq = ++requestSeqRef.current;
      const isStale = () =>
        seq !== requestSeqRef.current || priv !== privacyRef.current;

      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const [peopleRes, boardRes] = await Promise.all([
          getSocialPeople(false),
          getSocialPeopleByWeek(from, to, priv),
        ]);
        if (isStale()) return;

        const [wrSettled, calSettled] = await Promise.allSettled([
          getWeeklyReview(priv),
          getCalendar(from, to, { privacy: priv }),
        ]);
        if (isStale()) return;

        const nextSectionErrors: string[] = [];
        if (wrSettled.status === "fulfilled" && wrSettled.value?.asOfDate) {
          setAsOfDate(wrSettled.value.asOfDate);
        } else if (wrSettled.status === "rejected") {
          nextSectionErrors.push("Couldn't load weekly summary date.");
        }
        if (calSettled.status === "fulfilled") {
          setCalendar(calSettled.value);
        } else {
          nextSectionErrors.push("Couldn't load calendar readback.");
        }
        setSectionError(
          nextSectionErrors.length > 0 ? nextSectionErrors.join(" ") : null,
        );
        setPeople(peopleRes);
        setBoard(boardRes);

        const nextPersonId =
          options?.targetPersonId !== undefined
            ? options.targetPersonId
            : (peopleRes.find((p) => p.pinnedToHome)?.id ??
              peopleRes[0]?.id ??
              null);

        if (nextPersonId) {
          setSelectedPersonId(nextPersonId);
          setDetailRefreshTick((t) => t + 1);
        } else {
          setSelectedPersonId(null);
          setSelectedDetail(null);
          setDetailError(null);
        }
        setError(null);
      } catch (err) {
        if (isStale()) return;
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load Social Life.",
        );
      } finally {
        if (!isStale()) {
          setLoading(false);
        }
      }
    },
    [markExpired, privacy, weekStart],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadSocial({ silent: false, privacyFlag: privacy });
    }, 0);
    return () => clearTimeout(id);
  }, [loadSocial, privacy, weekStart]);

  useFocusRevalidation(() => {
    void loadSocial({ silent: true, privacyFlag: privacy });
  }, true);

  useEffect(() => {
    if (!selectedPersonId) return;
    let cancelled = false;
    const personId = selectedPersonId;
    getSocialPersonDetail(personId)
      .then((detailRes) => {
        if (cancelled) return;
        setSelectedDetail(detailRes);
        setDetailError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setDetailError(
          err instanceof Error ? err.message : "Couldn't load person journal.",
        );
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPersonId, detailRefreshTick, markExpired]);

  function selectPerson(personId: string, openMobileJournal = false) {
    if (openMobileJournal) {
      setSavedScrollY(window.scrollY);
      setMobileJournalOpen(true);
    }
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    setSelectedPersonId(personId);
  }

  function closeMobileJournal() {
    setMobileJournalOpen(false);
    const y = savedScrollY;
    requestAnimationFrame(() => {
      window.scrollTo(0, y);
    });
  }

  async function handleAddPerson(e: FormEvent) {
    e.preventDefault();
    if (!newPersonName.trim()) return;
    setAddingPerson(true);
    setError(null);
    try {
      const created = await createSocialPerson({
        name: newPersonName.trim(),
      });
      setNewPersonName("");
      setAddPersonOpen(false);
      await loadSocial({ silent: true, targetPersonId: created.id });
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        markExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to add person.");
    } finally {
      setAddingPerson(false);
    }
  }

  const visibleBoardRows = useMemo(() => {
    const rows = board?.people ?? [];
    if (!actionsOnly) return rows;
    return rows.filter((r) => r.dueFollowUpCount > 0);
  }, [board, actionsOnly]);

  const totalDueCount = useMemo(
    () =>
      (board?.people ?? []).reduce((sum, r) => sum + r.dueFollowUpCount, 0),
    [board],
  );

  const filteredMobilePeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    return people.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [people, peopleSearch]);

  const mobileDayItems = useMemo(() => {
    const items: Array<{
      personId: string;
      personName: string;
      id: string;
      kind: SocialPlanKind;
      description: string;
    }> = [];
    for (const row of board?.people ?? []) {
      const dayEntry = row.days.find((d) => d.date === mobileDay);
      for (const item of dayEntry?.items ?? []) {
        items.push({
          personId: row.personId,
          personName: row.name,
          id: item.id,
          kind: item.kind,
          description: item.description,
        });
      }
    }
    return items;
  }, [board, mobileDay]);

  return (
    <>
      {/* Header Controls */}
      <section className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-outline-variant">
        <div className="flex items-center gap-3">
          <Image
            src="/art/campus-cafe.svg"
            alt="Campus café engraving"
            width={96}
            height={57}
            className="w-20 h-12 object-cover rounded border border-outline-variant/60 shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[34px] leading-[1.08] lg:text-[42px] text-on-surface">
                Social Life
              </h1>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const today = getTodayKolkataIso();
                    setWeekStart(getMondayOfWeekIso(today));
                    setMobileDay(today);
                  }}
                  className="px-2.5 py-1 rounded bg-surface-container text-[12px] font-medium text-on-surface"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => {
                    const prev = addDaysIso(weekStart, -7);
                    setWeekStart(prev);
                    setMobileDay(prev);
                  }}
                  className="w-8 h-8 rounded border border-outline-variant inline-flex items-center justify-center text-on-surface"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => {
                    const next = addDaysIso(weekStart, 7);
                    setWeekStart(next);
                    setMobileDay(next);
                  }}
                  className="w-8 h-8 rounded border border-outline-variant inline-flex items-center justify-center text-on-surface"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="text-[12px] text-on-surface-variant tabular-nums">
              {formatIsoDate(weekStart)} – {formatIsoDate(weekEnd)} ·{" "}
              {people.length} people
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={privacy}
            onClick={() => setPrivacy((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border text-[12px] font-medium ${
              privacy
                ? "bg-surface-container border-primary text-on-surface"
                : "border-outline-variant text-on-surface-variant"
            }`}
          >
            {privacy ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
            <span>{privacy ? "Privacy on" : "Privacy off"}</span>
          </button>
          <button
            type="button"
            aria-pressed={actionsOnly}
            onClick={() => setActionsOnly((v) => !v)}
            className={`px-3 py-2 rounded border text-[12px] font-medium tabular-nums ${
              actionsOnly
                ? "bg-surface-container border-primary text-on-surface"
                : "border-outline-variant text-on-surface"
            }`}
          >
            Due follow-ups ({totalDueCount})
          </button>
          <button
            ref={logTriggerRef}
            type="button"
            onClick={() => setLogOpen(true)}
            className="px-4 py-2 rounded bg-primary text-on-primary text-[12px] font-medium"
          >
            Log interaction
          </button>
          <button
            type="button"
            onClick={() => setAddPersonOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded border border-primary bg-surface text-primary text-[12px] font-medium"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add person</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void loadSocial({ silent: false, privacyFlag: privacy })
            }
            aria-label="Refresh Social Life"
            className="p-2 rounded border border-outline-variant text-on-surface-variant hover:text-on-surface"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Inline Add Person Form */}
      {addPersonOpen && (
        <form
          onSubmit={handleAddPerson}
          className="rounded border border-outline-variant bg-surface-container/40 p-4 flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1 flex-1 min-w-[200px] text-[12px] text-on-surface-variant">
            <span>Person name</span>
            <input
              type="text"
              value={newPersonName}
              placeholder="e.g. Kabir"
              onChange={(e) => setNewPersonName(e.target.value)}
              required
              className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
            />
          </label>
          <button
            type="submit"
            disabled={addingPerson}
            className="px-4 py-2 rounded bg-primary text-on-primary text-[12px] font-medium"
          >
            {addingPerson ? "Adding..." : "Save person"}
          </button>
          <button
            type="button"
            onClick={() => setAddPersonOpen(false)}
            className="px-3 py-2 text-[12px] text-on-surface-variant"
          >
            Cancel
          </button>
        </form>
      )}

      {loading ? (
        <p className="py-6 text-[14px] text-on-surface-variant">
          Loading Social Life...
        </p>
      ) : error ? (
        <div className="rounded border border-outline-variant bg-surface-container p-5 flex items-center justify-between gap-4">
          <p className="text-[14px] text-on-surface">{error}</p>
          <button
            type="button"
            onClick={() =>
              void loadSocial({ silent: false, privacyFlag: privacy })
            }
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[13px] font-medium text-on-surface"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* DESKTOP: PEOPLE × WEEK BOARD */}
          <section
            aria-label="People by week board"
            className="hidden lg:block border border-outline-variant rounded overflow-hidden bg-surface"
          >
            <div className="grid grid-cols-[130px_140px_repeat(7,minmax(0,1fr))] bg-surface-container/60 border-b border-outline-variant text-[12px] font-medium text-on-surface-variant tabular-nums">
              <div className="p-2.5 border-r border-outline-variant">Person</div>
              <div className="p-2.5 border-r border-outline-variant">
                Unscheduled
              </div>
              {weekDays.map((d) => (
                <div
                  key={d}
                  className="p-2.5 border-r last:border-r-0 border-outline-variant"
                >
                  {formatIsoDate(d)}
                </div>
              ))}
            </div>

            {visibleBoardRows.length === 0 ? (
              <div className="p-5 text-[13px] text-on-surface-variant">
                No people match this view yet. Add a person to begin.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant">
                {visibleBoardRows.map((row) => (
                  <div
                    key={row.personId}
                    className={`grid grid-cols-[130px_140px_repeat(7,minmax(0,1fr))] text-[12px] ${
                      selectedPersonId === row.personId
                        ? "bg-surface-container/35"
                        : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void selectPerson(row.personId, false)}
                      className="p-2.5 border-r border-outline-variant text-left flex flex-col gap-0.5 hover:bg-surface-container/50"
                    >
                      <span className="font-medium text-on-surface">
                        {row.name}
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        {row.stage ?? "contact"}
                        {row.dueFollowUpCount > 0
                          ? ` · ${row.dueFollowUpCount} due`
                          : ""}
                      </span>
                    </button>

                    <div className="p-2 border-r border-outline-variant flex flex-col gap-1">
                      {row.unscheduled.map((u) => (
                        <div
                          key={u.id}
                          className="rounded bg-surface-container/70 px-2 py-1 text-[11px] text-on-surface"
                        >
                          <span className="uppercase text-[9px] text-on-surface-variant block">
                            {kindBadgeLabel(u.kind)}
                          </span>
                          {u.description}
                        </div>
                      ))}
                    </div>

                    {weekDays.map((d) => {
                      const dayObj = row.days.find((x) => x.date === d);
                      return (
                        <div
                          key={d}
                          className="p-2 border-r last:border-r-0 border-outline-variant flex flex-col gap-1"
                        >
                          {(dayObj?.items ?? []).map((item) => (
                            <div
                              key={item.id}
                              className={`rounded px-2 py-1 text-[11px] ${
                                item.kind === "confirmed"
                                  ? "bg-primary text-on-primary"
                                  : "bg-surface-container text-on-surface"
                              }`}
                            >
                              <span className="uppercase text-[9px] opacity-80 block">
                                {kindBadgeLabel(item.kind)}
                              </span>
                              {item.description}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* PHONE: WEEK / PEOPLE NAVIGATION */}
          <section className="lg:hidden flex flex-col gap-4">
            {mobileJournalOpen &&
            selectedDetail &&
            selectedDetail.person.id === selectedPersonId ? (
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={closeMobileJournal}
                  className="w-fit text-[13px] font-medium text-on-surface underline decoration-outline-variant underline-offset-4"
                >
                  ← Back to Social Life
                </button>
                <SocialPersonJournal
                  key={selectedDetail.person.id}
                  detail={selectedDetail}
                  privacy={privacy}
                  onUpdated={() =>
                    loadSocial({
                      silent: true,
                      targetPersonId: selectedDetail.person.id,
                    })
                  }
                  onOpenLogForPerson={() => setLogOpen(true)}
                  onUnauthorized={markExpired}
                />
              </div>
            ) : (
              <>
                <div
                  className="flex items-center gap-2"
                  role="tablist"
                  aria-label="Mobile Social Life view"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobileTab === "week"}
                    onClick={() => setMobileTab("week")}
                    className={`px-3.5 py-2 rounded text-[13px] font-medium ${
                      mobileTab === "week"
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container text-on-surface"
                    }`}
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobileTab === "people"}
                    onClick={() => setMobileTab("people")}
                    className={`px-3.5 py-2 rounded text-[13px] font-medium ${
                      mobileTab === "people"
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container text-on-surface"
                    }`}
                  >
                    People
                  </button>
                </div>

                {mobileTab === "week" ? (
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-7 gap-1 text-center tabular-nums">
                      {weekDays.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setMobileDay(d)}
                          className={`py-2 rounded text-[11px] font-medium ${
                            mobileDay === d
                              ? "bg-primary text-on-primary"
                              : "bg-surface-container/50 text-on-surface-variant"
                          }`}
                        >
                          {formatIsoDate(d).split(",")[0]}
                          <br />
                          {d.slice(8)}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-col divide-y divide-outline-variant border-t border-b border-outline-variant">
                      {mobileDayItems.length === 0 ? (
                        <p className="py-4 text-[13px] text-on-surface-variant">
                          No social plans on {formatIsoDate(mobileDay)}.
                        </p>
                      ) : (
                        mobileDayItems.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              void selectPerson(item.personId, true)
                            }
                            className="py-3 text-left flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-[14px] font-medium text-on-surface">
                                {item.description}
                              </div>
                              <div className="text-[12px] text-on-surface-variant">
                                {item.personName} ·{" "}
                                {kindBadgeLabel(item.kind)}
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <input
                      type="search"
                      value={peopleSearch}
                      placeholder="Search people..."
                      aria-label="Search people"
                      onChange={(e) => setPeopleSearch(e.target.value)}
                      className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
                    />
                    <div className="flex flex-col divide-y divide-outline-variant border-t border-b border-outline-variant">
                      {filteredMobilePeople.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void selectPerson(p.id, true)}
                          className="py-3 text-left flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-[14px] font-medium text-on-surface">
                              {privacy ? `Contact ${idx + 1}` : p.name}
                            </div>
                            <div className="text-[12px] text-on-surface-variant">
                              {p.stage ?? "contact"}
                              {p.rating ? ` · ${p.rating}/5` : ""}
                            </div>
                          </div>
                          <span className="text-[12px] text-on-surface-variant">
                            Open journal
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* DESKTOP PERSON JOURNAL */}
          {detailLoading && (
            <p className="hidden lg:block text-[13px] text-on-surface-variant">
              Loading journal...
            </p>
          )}
          {detailError && (
            <div
              role="alert"
              className="hidden lg:flex rounded border border-outline-variant bg-surface-container p-4 items-center justify-between gap-3 text-[13px]"
            >
              <span>{detailError}</span>
              {selectedPersonId && (
                <button
                  type="button"
                  onClick={() => void selectPerson(selectedPersonId)}
                  className="px-3 py-1 rounded border border-outline-variant bg-surface text-[12px] font-medium"
                >
                  Retry
                </button>
              )}
            </div>
          )}
          {sectionError && (
            <div
              role="alert"
              className="rounded border border-outline-variant bg-surface-container p-3.5 flex items-center justify-between gap-3 text-[13px]"
            >
              <span>{sectionError}</span>
              <button
                type="button"
                onClick={() =>
                  void loadSocial({ silent: false, privacyFlag: privacy })
                }
                className="px-3 py-1 rounded border border-outline-variant bg-surface text-[12px] font-medium"
              >
                Retry
              </button>
            </div>
          )}
          {selectedDetail && selectedDetail.person.id === selectedPersonId && (
            <div className="hidden lg:block">
              <SocialPersonJournal
                key={selectedDetail.person.id}
                detail={selectedDetail}
                privacy={privacy}
                onUpdated={() =>
                  loadSocial({
                    silent: true,
                    targetPersonId: selectedDetail.person.id,
                  })
                }
                onOpenLogForPerson={() => setLogOpen(true)}
                onUnauthorized={markExpired}
              />
            </div>
          )}

          {/* CALENDAR READBACK & STUDY CAPACITY CHECK */}
          {calendar && (
            <section
              aria-labelledby="social-calendar-readback"
              className="rounded border border-outline-variant bg-surface-container/25 p-4 flex flex-col gap-2"
            >
              <h2
                id="social-calendar-readback"
                className="text-[13px] font-medium text-on-surface"
              >
                Confirmed Calendar &amp; Study Capacity Readback
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 text-[11px] tabular-nums">
                {calendar.days.map((day) => (
                  <div
                    key={day.date}
                    className="rounded border border-outline-variant/60 bg-surface p-2 flex flex-col gap-1"
                  >
                    <span className="font-medium text-on-surface">
                      {formatIsoDate(day.date)}
                    </span>
                    <span className="text-on-surface-variant">
                      Study cap: {day.capacityUnits}u ({day.remainingUnits}u free)
                    </span>
                    {day.socialItems.map((s) => (
                      <span key={s.planId} className="text-on-surface truncate">
                        • {s.description}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}

          <SocialInteractionPanel
            open={logOpen}
            people={people}
            defaultPersonId={selectedPersonId ?? undefined}
            defaultDate={asOfDate}
            privacy={privacy}
            onClose={() => setLogOpen(false)}
            onSaved={(savedPersonId) => {
              void loadSocial({
                silent: true,
                targetPersonId: savedPersonId,
              });
            }}
            onUnauthorized={markExpired}
            restoreFocusTo={logTriggerRef}
          />
        </>
      )}
    </>
  );
}
