import { useCallback, useEffect, useRef, useState } from "react";

interface Status {
  state: "idle" | "running" | "failed";
  phase: "fetching" | "building" | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
  dataUpdated: string | null;
  refreshEnabled: boolean;
  missing: string[];
}

const TOKEN_KEY = "sgdev-refresh-token";
const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
};
const saveToken = (t: string) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
};

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

/**
 * Header control: shows when the data was fetched and, when the server has refresh
 * configured, pulls new data and rebuilds the site on click.
 */
export default function RefreshButton({ initialUpdated }: { initialUpdated: string | null }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [server, setServer] = useState<"unknown" | "up" | "absent">("unknown");
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);
  const startedHere = useRef(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const s = (await res.json()) as Status;
      setServer("up");
      setStatus(s);
      return s;
    } catch {
      setServer("absent");
      return null;
    }
  }, []);

  const stopPolling = () => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = null;
  };

  const poll = useCallback(() => {
    stopPolling();
    pollRef.current = window.setInterval(async () => {
      const s = await fetchStatus();
      if (!s || s.state === "running") return;
      stopPolling();
      if (s.state === "idle" && startedHere.current) {
        setMessage("Updated, reloading…");
        window.setTimeout(() => window.location.reload(), 600);
      } else if (s.state === "failed") {
        setMessage(s.lastError ?? "Refresh failed");
      }
      startedHere.current = false;
    }, 2000);
  }, [fetchStatus]);

  useEffect(() => {
    setToken(readToken());
    fetchStatus().then((s) => {
      if (s?.state === "running") poll();
    });
    return stopPolling;
  }, [fetchStatus, poll]);

  async function trigger(t: string) {
    setMessage(null);
    const res = await fetch("/api/refresh", { method: "POST", headers: { Authorization: `Bearer ${t}` } });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      saveToken("");
      setToken("");
      setOpen(true);
      setMessage("Wrong token");
      return;
    }
    if (res.status === 202 || res.status === 409) {
      saveToken(t);
      setOpen(false);
      startedHere.current = true;
      setStatus(body as Status);
      poll();
      return;
    }
    setMessage(body.error ?? `Refresh failed (${res.status})`);
  }

  function onClick() {
    const t = readToken();
    if (t) void trigger(t);
    else setOpen((o) => !o);
  }

  const running = status?.state === "running";
  const updated = status?.dataUpdated ?? initialUpdated;
  const canRefresh = server === "up" && status?.refreshEnabled;
  const label = running ? (status?.phase === "building" ? "Building…" : "Fetching…") : "Refresh";

  return (
    <div className="relative flex items-center gap-2 font-mono text-[11px]">
      <span className="hidden text-[var(--muted)] sm:inline" title={updated ?? undefined}>
        Data {fmt(updated)}
      </span>
      {canRefresh && (
        <button
          type="button"
          onClick={onClick}
          disabled={running}
          aria-busy={running}
          className="inline-flex items-center gap-1.5 border border-[var(--grid)] bg-[var(--surface)] px-2.5 py-1.5 uppercase tracking-[0.08em] text-[var(--muted)] transition-colors hover:border-[var(--muted)] hover:text-[var(--text)] disabled:cursor-progress"
          title="Pull new data from Artificial Analysis and arena.ai, then rebuild"
        >
          <span aria-hidden className={running ? "inline-block animate-spin" : "inline-block"}>
            ↻
          </span>
          {label}
        </button>
      )}
      {server === "up" && status && !status.refreshEnabled && (
        <span className="hidden text-[var(--muted)] md:inline" title={`Set ${status.missing.join(" and ")} on the server`}>
          · refresh off
        </span>
      )}
      {open && !running && (
        <form
          className="absolute right-0 top-full z-50 mt-2 w-64 space-y-2 border border-[var(--grid)] bg-[var(--surface)] p-3 shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            if (token.trim()) void trigger(token.trim());
          }}
        >
          <label className="block space-y-1">
            <span className="text-[var(--muted)]">Refresh token</span>
            <input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full border border-[var(--grid)] bg-[var(--bg)] px-2 py-1.5 text-[var(--text)] outline-none focus:border-[var(--electric)]"
            />
          </label>
          <button
            type="submit"
            className="w-full border border-[var(--grid)] bg-[var(--grid)] px-2 py-1.5 uppercase tracking-[0.08em] text-[var(--text)] hover:border-[var(--muted)]"
          >
            Pull new data
          </button>
          <p className="m-0 text-[10px] text-[var(--muted)]">Stored in this browser only.</p>
        </form>
      )}
      {message && (
        <span role="status" className="absolute right-0 top-full mt-2 whitespace-nowrap text-[var(--muted)]">
          {message}
        </span>
      )}
    </div>
  );
}
