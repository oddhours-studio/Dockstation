"use client";

import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  History,
  Info,
  PanelRight,
  Plus,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  ApiError,
  cancelHagenRun,
  createHagenRun,
  exportHagenConversation,
  getHagenConversation,
  getHagenProposal,
  getHagenRun,
  listHagenConversations,
  resumeHagenRun,
  undoHagenRun,
  type HagenConversationEntry,
  type HagenProposalDetail,
  type HagenRunStatusResponse,
} from "@/lib/api";
import { HagenIntelligence } from "./HagenIntelligence";
import {
  HagenConversationTurn,
  hagenStatus,
  isHagenActive,
} from "./HagenConversationTurn";
import { HAGEN_STORAGE_KEY } from "./useHagenRun";

const suggestions = [
  "How am I doing across my three goals?",
  "Can I finish my CE syllabus a week earlier?",
  "I completed three Engineering Mechanics lectures today.",
  "What should I prioritise this week?",
  "Can I keep Friday free?",
  "Where am I falling behind?",
];
const draftKey = (root: string | null) =>
  `dockstation.hagen.draft.${root ?? "new"}`;
const scrollKey = (root: string) => `dockstation.hagen.scroll.${root}`;
type Turn = HagenRunStatusResponse;

function HagenDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      data-workspace-drawer
      className="hagen-drawer"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-outline-variant/70 px-4 py-3">
          <h2 className="font-display text-[23px]">{title}</h2>
          <button
            type="button"
            className="hagen-control"
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
          >
            <X size={17} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </dialog>
  );
}

function ConversationHistory({
  onOpen,
  onNew,
  onUnauthorized,
}: {
  onOpen: (id: string) => void;
  onNew: () => void;
  onUnauthorized: () => void;
}) {
  const [items, setItems] = useState<HagenConversationEntry[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const request = useRef<AbortController | null>(null);
  const load = useCallback(
    async (offset: number) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setStatus("loading");
      try {
        const result = await listHagenConversations(offset, controller.signal);
        if (controller.signal.aborted) return;
        setItems((previous) =>
          offset
            ? [
                ...previous,
                ...result.conversations.filter(
                  (item) =>
                    !previous.some((entry) => entry.runId === item.runId),
                ),
              ]
            : result.conversations,
        );
        setNext(result.nextOffset);
        setStatus("ready");
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) onUnauthorized();
        else setStatus("error");
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    const start = window.setTimeout(() => void load(0), 0);
    return () => {
      clearTimeout(start);
      request.current?.abort();
    };
  }, [load]);

  return (
    <div className="space-y-4 p-4">
      <button
        type="button"
        className="hagen-control hagen-primary"
        onClick={onNew}
      >
        <Plus size={15} aria-hidden />
        New conversation
      </button>
      <ul className="divide-y divide-outline-variant/50">
        {items.map((item) => (
          <li key={item.runId}>
            <button
              type="button"
              className="w-full rounded-md px-2 py-3 text-left hover:bg-surface-container/65"
              onClick={() => onOpen(item.runId)}
            >
              <span className="block break-words text-sm font-medium">
                {item.title || "Conversation"}
              </span>
              <time
                className="mt-1 block text-xs text-on-surface-variant"
                dateTime={item.updatedAt}
              >
                {new Date(item.updatedAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "Asia/Kolkata",
                })}
              </time>
            </button>
          </li>
        ))}
      </ul>
      {status === "loading" && (
        <p role="status" className="text-xs text-on-surface-variant">
          Loading conversations…
        </p>
      )}
      {status === "ready" && !items.length && (
        <p className="text-sm text-on-surface-variant">
          Your conversations will appear here.
        </p>
      )}
      {status === "error" && (
        <button
          type="button"
          className="hagen-control"
          onClick={() => void load(next ?? 0)}
        >
          Retry loading history
        </button>
      )}
      {status === "ready" && next !== null && (
        <button
          type="button"
          className="hagen-control"
          onClick={() => void load(next)}
        >
          Load older conversations
        </button>
      )}
    </div>
  );
}

export function HagenBriefingView() {
  const { markExpired } = useAuth();
  const query = useSearchParams();
  const queryRunId = query.get("runId");
  const newConversation = query.has("new");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [opening, setOpening] = useState(true);
  const [openFailed, setOpenFailed] = useState(false);
  const [linkedProposal, setLinkedProposal] =
    useState<HagenProposalDetail | null>(null);
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    error: boolean;
    message: string;
  } | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [intelligence, setIntelligence] = useState(true);
  const [drawer, setDrawer] = useState<"history" | "intelligence" | null>(null);
  const [jumpVisible, setJumpVisible] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const root = useRef<string | null>(null);
  const selected = useRef<string | null | undefined>(undefined);
  const generation = useRef(0);
  const openingRequest = useRef<AbortController | null>(null);
  const exportRequest = useRef<AbortController | null>(null);
  const request = useRef<{
    text: string;
    parent: string | null;
    key: string;
  } | null>(null);
  const submitting = useRef(false);
  const acting = useRef(false);
  const followLatest = useRef(true);
  const scrollRestore = useRef<number | null>(null);
  const mounted = useRef(true);
  const pendingRead = useRef(new Map<string, Promise<Turn>>());
  const actionVersion = useRef(0);

  const latest = turns.at(-1)?.run;
  const tipId = latest?.id;
  const waiting = isHagenActive(latest);
  const preview = latest?.validatedOutput?.selectedOptionPreview ?? undefined;
  const linkedId =
    preview &&
    !turns.some((turn) =>
      turn.proposals.some((proposal) => proposal.id === preview.proposalId),
    )
      ? preview.proposalId
      : undefined;

  useEffect(() => {
    if (!linkedId) return;
    let current = true;
    void getHagenProposal(linkedId).then(
      (proposal) => {
        if (current) setLinkedProposal(proposal);
      },
      (err: unknown) => {
        if (current && err instanceof ApiError && err.status === 401)
          markExpired();
      },
    );
    return () => {
      current = false;
    };
  }, [linkedId, markExpired]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      openingRequest.current?.abort();
      exportRequest.current?.abort();
    };
  }, []);

  const loadConversation = useCallback(
    async (id: string | null) => {
      if (selected.current === id) return;
      const version = ++generation.current;
      selected.current = id;
      openingRequest.current?.abort();
      exportRequest.current?.abort();
      exportRequest.current = null;
      setExporting(false);
      setExportNotice(null);
      setError("");
      setPollError("");
      setOpening(!!id);
      setOpenFailed(false);
      setJumpVisible(false);
      if (!id) {
        localStorage.removeItem(HAGEN_STORAGE_KEY);
        root.current = null;
        followLatest.current = true;
        scrollRestore.current = null;
        setTurns([]);
        setText(sessionStorage.getItem(draftKey(null)) ?? "");
        return;
      }
      const controller = new AbortController();
      openingRequest.current = controller;
      try {
        const response = await getHagenConversation(id, controller.signal);
        if (controller.signal.aborted || version !== generation.current) return;
        localStorage.setItem(HAGEN_STORAGE_KEY, id);
        root.current = response.turns[0]?.run.id ?? id;
        const previousScroll = sessionStorage.getItem(scrollKey(root.current));
        scrollRestore.current =
          previousScroll === null ? null : Number(previousScroll);
        followLatest.current = previousScroll === null;
        setTurns(response.turns);
        setText(sessionStorage.getItem(draftKey(root.current)) ?? "");
      } catch (err) {
        if (controller.signal.aborted || version !== generation.current) return;
        selected.current = undefined;
        setOpenFailed(true);
        if (err instanceof ApiError && err.status === 401) markExpired();
        else
          setError(
            err instanceof Error
              ? err.message
              : "Could not open this conversation.",
          );
      } finally {
        if (!controller.signal.aborted && version === generation.current)
          setOpening(false);
      }
    },
    [markExpired],
  );

  useEffect(() => {
    const start = window.setTimeout(() => {
      void loadConversation(
        newConversation
          ? null
          : (queryRunId ?? localStorage.getItem(HAGEN_STORAGE_KEY)),
      );
    }, 0);
    return () => clearTimeout(start);
  }, [newConversation, queryRunId, loadConversation]);

  useLayoutEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const viewport = window.visualViewport;
    const fit = () =>
      element.style.setProperty(
        "--hagen-height",
        `${Math.max(240, (viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0) - element.getBoundingClientRect().top)}px`,
      );
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);

  useLayoutEffect(() => {
    const element = textarea.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 145)}px`;
  }, [text]);

  useLayoutEffect(() => {
    const element = transcript.current;
    if (!element || opening) return;
    if (scrollRestore.current !== null) {
      element.scrollTop = scrollRestore.current;
      scrollRestore.current = null;
    } else if (followLatest.current) element.scrollTop = element.scrollHeight;
  }, [turns, opening]);

  const refresh = useCallback(async (id: string) => {
    const version = generation.current;
    const observedAction = actionVersion.current;
    let pending = pendingRead.current.get(id);
    if (!pending) {
      const reads = pendingRead.current;
      const started = getHagenRun(id).finally(() => {
        if (reads.get(id) === started) reads.delete(id);
      });
      pending = started;
      reads.set(id, started);
    }
    const next = await pending;
    if (
      !mounted.current ||
      generation.current !== version ||
      actionVersion.current !== observedAction
    )
      return next;
    setTurns((current) => {
      const index = current.findIndex((turn) => turn.run.id === id);
      if (
        index < 0 ||
        Date.parse(current[index].run.updatedAt) >
          Date.parse(next.run.updatedAt) ||
        JSON.stringify(current[index]) === JSON.stringify(next)
      )
        return current;
      return current.map((turn, at) => (at === index ? next : turn));
    });
    return next;
  }, []);

  useEffect(() => {
    if (!tipId || !waiting || opening) return;
    let stopped = false;
    let timer: number;
    async function poll(id: string) {
      try {
        const turn = await refresh(id);
        if (stopped) return;
        setPollError("");
        if (!isHagenActive(turn.run)) return;
        const retry =
          turn.run.status === "retry_wait" && turn.run.nextRetryAt
            ? Date.parse(turn.run.nextRetryAt) - Date.now() + 150
            : 1500;
        timer = window.setTimeout(
          () => void poll(id),
          Math.max(1200, Math.min(30_000, retry)),
        );
      } catch (err) {
        if (stopped) return;
        if (err instanceof ApiError && err.status === 401) markExpired();
        else {
          setPollError("Run status is temporarily unavailable. Reconnecting…");
          timer = window.setTimeout(() => void poll(id), 3000);
        }
      }
    }
    timer = window.setTimeout(() => void poll(tipId), 500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [tipId, waiting, opening, refresh, markExpired]);

  const refreshTurn = useCallback(
    async (id: string) => {
      if (
        linkedProposal?.id &&
        (linkedProposal.sourceRunId ?? linkedProposal.runId) === id
      ) {
        setLinkedProposal(await getHagenProposal(linkedProposal.id));
      } else await refresh(id);
    },
    [linkedProposal, refresh],
  );

  const writeDraft = useCallback((value: string) => {
    setText(value);
    sessionStorage.setItem(draftKey(root.current), value);
  }, []);
  const populate = useCallback(
    (value: string) => {
      writeDraft(value);
      textarea.current?.focus();
    },
    [writeDraft],
  );

  function show(id: string | null) {
    if (id) localStorage.setItem(HAGEN_STORAGE_KEY, id);
    else localStorage.removeItem(HAGEN_STORAGE_KEY);
    window.history.replaceState(
      null,
      "",
      id ? `/hagen?runId=${encodeURIComponent(id)}` : "/hagen?new=1",
    );
  }

  function switchTo(id: string | null) {
    if (submitting.current || acting.current) return;
    setDrawer(null);
    show(id);
    void loadConversation(id);
  }

  const report = useCallback(
    (problem: unknown) => {
      if (problem instanceof ApiError && problem.status === 401) markExpired();
      else
        setError(
          problem instanceof Error
            ? problem.message
            : "Hagen could not complete that action.",
        );
    },
    [markExpired],
  );

  const send = useCallback(
    async (value: string) => {
      const prompt = value.trim();
      if (
        !prompt ||
        submitting.current ||
        acting.current ||
        waiting ||
        opening ||
        openFailed ||
        prompt.length > 6000
      )
        return;
      const version = generation.current;
      const parent = tipId ?? null;
      const storage = draftKey(root.current);
      if (
        !request.current ||
        request.current.text !== prompt ||
        request.current.parent !== parent
      )
        request.current = { text: prompt, parent, key: crypto.randomUUID() };
      submitting.current = true;
      setSending(true);
      setError("");
      try {
        const response = await createHagenRun({
          originalRequest: prompt,
          trigger: parent ? "follow_up" : "free_text",
          parentRunId: parent ?? undefined,
          clientRequestId: request.current.key,
        });
        if (generation.current !== version) return;
        const laterDraft = sessionStorage.getItem(storage);
        const keep =
          laterDraft != null && laterDraft.trim() !== prompt ? laterDraft : "";
        sessionStorage.removeItem(storage);
        root.current ??= response.run.id;
        sessionStorage.setItem(draftKey(root.current), keep);
        if (!mounted.current) {
          localStorage.setItem(HAGEN_STORAGE_KEY, response.run.id);
          return;
        }
        followLatest.current = true;
        setJumpVisible(false);
        selected.current = response.run.id;
        setTurns((previous) => [
          ...previous.filter((entry) => entry.run.id !== response.run.id),
          response,
        ]);
        setText(keep);
        request.current = null;
        show(response.run.id);
      } catch (err) {
        if (mounted.current && generation.current === version) report(err);
      } finally {
        submitting.current = false;
        if (mounted.current) setSending(false);
      }
    },
    [opening, openFailed, report, tipId, waiting],
  );

  const perform = useCallback(
    async (id: string, action: (id: string) => Promise<Turn>) => {
      if (acting.current || submitting.current) return;
      acting.current = true;
      const version = generation.current;
      setActionBusy(true);
      setError("");
      try {
        const turn = await action(id);
        actionVersion.current++;
        pendingRead.current.delete(id);
        if (mounted.current && version === generation.current) {
          setTurns((previous) =>
            previous.map((item) => (item.run.id === id ? turn : item)),
          );
          setPollError("");
        }
      } catch (err) {
        if (mounted.current && version === generation.current) report(err);
      } finally {
        acting.current = false;
        if (mounted.current) setActionBusy(false);
      }
    },
    [report],
  );
  const undo = useCallback(
    (id: string) => void perform(id, undoHagenRun),
    [perform],
  );

  async function exportChat() {
    if (
      !tipId ||
      opening ||
      openFailed ||
      sending ||
      actionBusy ||
      exportRequest.current
    )
      return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportNotice(null);
    try {
      // Read the selected branch from the server, rather than exporting
      // potentially stale or abbreviated messages currently on screen.
      const data = await exportHagenConversation(tipId, controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hagen-chat-${data.exportedAt.slice(0, 10)}-${tipId.slice(0, 8)}.json`;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportNotice({
        error: false,
        message: "Chat export download started. Review personal details before sharing.",
      });
    } catch (err) {
      if (controller.signal.aborted || !mounted.current) return;
      if (err instanceof ApiError && err.status === 401) markExpired();
      else
        setExportNotice({
          error: true,
          message: err instanceof Error ? err.message : "Could not export chat.",
        });
    } finally {
      if (exportRequest.current === controller) {
        exportRequest.current = null;
        if (mounted.current) setExporting(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(text);
  }

  return (
    <div ref={workspace} className="hagen-workspace">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-outline-variant/75 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-container text-primary">
              <Sparkles size={18} aria-hidden />
            </span>
            <div>
              <h1 className="font-display text-[23px] leading-none">Hagen</h1>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                <span
                  className={`size-1.5 rounded-full ${waiting ? "bg-warning" : "bg-primary"}`}
                />
                {opening ? "Opening conversation" : hagenStatus(latest)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              className="hagen-control"
              aria-label="New conversation"
              title="New conversation"
              disabled={sending || actionBusy}
              onClick={() => switchTo(null)}
            >
              <Plus size={16} aria-hidden />
              <span className="hidden sm:inline">New</span>
            </button>
            <button
              type="button"
              className="hagen-control"
              aria-label="Conversation history"
              title="Conversation history"
              disabled={sending || actionBusy}
              onClick={() => setDrawer("history")}
            >
              <History size={16} aria-hidden />
              <span className="hidden xl:inline">History</span>
            </button>
            <button
              type="button"
              className="hagen-control"
              aria-label={exporting ? "Exporting chat" : "Export chat"}
              title="Download this conversation with tool calls and results. May contain personal details."
              disabled={
                !tipId || opening || openFailed || sending || actionBusy || exporting
              }
              onClick={() => void exportChat()}
            >
              <Download size={16} aria-hidden />
              <span className="hidden sm:inline">
                {exporting ? "Exporting…" : "Export"}
              </span>
            </button>
            <button
              type="button"
              className="hagen-control"
              aria-label="Briefing privacy"
              aria-pressed={privacy}
              title="Hide identifying details in the weekly briefing"
              onClick={() => setPrivacy((value) => !value)}
            >
              {privacy ? (
                <EyeOff size={16} aria-hidden />
              ) : (
                <Eye size={16} aria-hidden />
              )}
              <span className="hidden xl:inline">Privacy</span>
            </button>
            <button
              type="button"
              className="hagen-control hagen-briefing-desktop"
              aria-expanded={intelligence}
              aria-controls="hagen-intelligence"
              aria-label="Toggle weekly intelligence"
              title="Weekly intelligence"
              onClick={() => setIntelligence((value) => !value)}
            >
              <PanelRight size={16} aria-hidden />
            </button>
            <button
              type="button"
              className="hagen-control hagen-briefing-mobile"
              aria-label="Open weekly intelligence"
              title="Weekly intelligence"
              onClick={() => setDrawer("intelligence")}
            >
              <PanelRight size={16} aria-hidden />
            </button>
            <details className="relative">
              <summary
                className="hagen-control cursor-pointer list-none"
                aria-label="Agent details"
                title="Agent details"
              >
                <Info size={16} aria-hidden />
              </summary>
              <div className="absolute right-0 z-10 mt-2 w-64 rounded-lg border border-outline-variant bg-surface p-3 text-xs leading-5 shadow-sm">
                <p>
                  Model used{" "}
                  <strong>
                    {latest?.model ?? "Available when a run responds"}
                  </strong>
                </p>
                {latest?.tokenUsage?.totalTokens != null && (
                  <p>
                    Tokens{" "}
                    {latest.tokenUsage.totalTokens.toLocaleString("en-IN")}
                  </p>
                )}
                <p className="mt-2 text-on-surface-variant">
                  Briefing privacy hides identifying details in the weekly
                  panel.
                </p>
              </div>
            </details>
          </div>
        </header>

        <div
          ref={transcript}
          role="region"
          aria-label="Conversation"
          data-hagen-transcript
          tabIndex={0}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-y-contain"
          onWheel={(event) => {
            if (event.deltaY < 0 && !event.ctrlKey)
              followLatest.current = false;
          }}
          onScroll={() => {
            const element = transcript.current;
            if (!element) return;
            const distanceFromBottom =
              element.scrollHeight - element.scrollTop - element.clientHeight;
            const atBottom = distanceFromBottom <= 2;
            followLatest.current = atBottom;
            setJumpVisible(distanceFromBottom >= 100);
            if (root.current) {
              if (atBottom) sessionStorage.removeItem(scrollKey(root.current));
              else
                sessionStorage.setItem(
                  scrollKey(root.current),
                  String(element.scrollTop),
                );
            }
          }}
        >
          <div className="mx-auto flex w-full max-w-[49.5rem] grow shrink-0 flex-col gap-8 px-3 py-5 sm:max-w-[51rem] sm:px-6 lg:py-8">
            {opening && !turns.length && (
              <p
                role="status"
                className="my-auto text-center text-sm text-on-surface-variant"
              >
                Opening conversation…
              </p>
            )}
            {!opening && !turns.length && !error && (
              <div className="mx-auto my-auto w-full max-w-lg py-3">
                <Image
                  src="/art/planners-desk.svg"
                  width={112}
                  height={70}
                  alt=""
                  className="mx-auto mb-4 h-14 w-auto opacity-80 sm:h-16"
                />
                <h2 className="text-center font-display text-[clamp(26px,4vw,36px)] leading-tight">
                  What can I help you with today?
                </h2>
                <div className="mt-5 grid gap-1.5 sm:grid-cols-2">
                  {suggestions.map((suggestion) => (
                    <button
                      type="button"
                      className="rounded-lg border border-outline-variant/65 bg-surface/65 px-3 py-2.5 text-left text-xs leading-5 hover:bg-surface-container sm:text-[13px]"
                      key={suggestion}
                      onClick={() => populate(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn, index) => (
              <HagenConversationTurn
                key={turn.run.id}
                turn={
                  index === turns.length - 1 &&
                  linkedId &&
                  linkedProposal?.id === linkedId
                    ? {
                        ...turn,
                        proposals: [...turn.proposals, linkedProposal],
                      }
                    : turn
                }
                selectedPreview={preview}
                onUnauthorized={markExpired}
                onDraft={populate}
                refresh={refreshTurn}
                onUndo={undo}
                onRetry={
                  index === turns.length - 1 && !waiting ? send : undefined
                }
              />
            ))}
            {sending && (
              <p role="status" className="text-xs text-on-surface-variant">
                Sending message…
              </p>
            )}
          </div>
          <div className="sticky bottom-0 z-10 shrink-0 border-t border-outline-variant/70 bg-surface px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
            {jumpVisible && turns.length > 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-0">
                <button
                  type="button"
                  className="hagen-control pointer-events-auto absolute bottom-2 left-1/2 -translate-x-1/2 border border-outline-variant bg-surface shadow-sm"
                  onClick={() => {
                    const element = transcript.current;
                    if (!element) return;
                    followLatest.current = true;
                    element.scrollTop = element.scrollHeight;
                  }}
                >
                  <ArrowDown size={14} aria-hidden />
                  Latest
                </button>
              </div>
            )}
            <div className="mx-auto max-w-[48rem]">
              {exportNotice && (
                <p
                  role={exportNotice.error ? "alert" : "status"}
                  className={`mb-2 text-xs ${exportNotice.error ? "text-error" : "text-on-surface-variant"}`}
                >
                  {exportNotice.message}
                </p>
              )}
              {pollError && (
                <p
                  role="status"
                  className="mb-2 text-xs text-on-surface-variant"
                >
                  {pollError}
                </p>
              )}
              {error && (
                <p role="alert" className="mb-2 text-xs text-error">
                  {error}
                  {openFailed && queryRunId && (
                    <button
                      type="button"
                      className="ml-2 underline"
                      onClick={() => void loadConversation(queryRunId)}
                    >
                      Retry opening
                    </button>
                  )}
                </p>
              )}
              <form
                onSubmit={submit}
                className="flex items-end gap-2 rounded-xl border border-outline-variant bg-surface-low/60 p-2 focus-within:border-primary/70"
              >
                <textarea
                  ref={textarea}
                  aria-label="Message Hagen"
                  maxLength={6000}
                  rows={1}
                  value={text}
                  onChange={(event) => writeDraft(event.target.value)}
                  placeholder="Ask Hagen anything about your plans, progress or schedule…"
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing &&
                      event.nativeEvent.keyCode !== 229
                    ) {
                      event.preventDefault();
                      void send(text);
                    }
                  }}
                  className="min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-[16px] leading-6 outline-none placeholder:text-on-surface-variant/85 sm:text-sm"
                />
                {waiting && tipId ? (
                  <button
                    type="button"
                    className="hagen-control hagen-primary"
                    disabled={actionBusy}
                    title="Stop execution"
                    aria-label="Stop execution"
                    onClick={() => void perform(tipId, cancelHagenRun)}
                  >
                    <Square size={15} aria-hidden />
                  </button>
                ) : latest?.status === "paused_credential" ? (
                  <button
                    type="button"
                    className="hagen-control"
                    disabled={actionBusy}
                    onClick={() => void perform(latest.id, resumeHagenRun)}
                  >
                    Resume after setup
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="hagen-control hagen-primary"
                    disabled={
                      !text.trim() ||
                      opening ||
                      openFailed ||
                      sending ||
                      actionBusy
                    }
                    aria-label="Send message"
                    title="Send message"
                  >
                    <ArrowUp size={18} aria-hidden />
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      </div>

      {intelligence && (
        <aside
          id="hagen-intelligence"
          aria-label="Weekly intelligence panel"
          className="hidden min-h-0 w-[clamp(258px,24vw,336px)] shrink-0 overflow-y-auto overscroll-contain border-l border-outline-variant/70 bg-surface-low/45 lg:block"
        >
          <HagenIntelligence
            key={String(privacy)}
            privacy={privacy}
            onUnauthorized={markExpired}
          />
        </aside>
      )}
      {drawer === "history" && (
        <HagenDrawer title="Conversations" onClose={() => setDrawer(null)}>
          <ConversationHistory
            onOpen={switchTo}
            onNew={() => switchTo(null)}
            onUnauthorized={markExpired}
          />
        </HagenDrawer>
      )}
      {drawer === "intelligence" && (
        <HagenDrawer
          title="Weekly intelligence"
          onClose={() => setDrawer(null)}
        >
          <HagenIntelligence
            key={String(privacy)}
            privacy={privacy}
            onUnauthorized={markExpired}
            showHeading={false}
          />
        </HagenDrawer>
      )}
    </div>
  );
}
