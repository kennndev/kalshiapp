"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount } from "wagmi";
import { Clock, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import { computeBaseDailySession } from "@/lib/baseDaily";

type SessionPhase = "break" | "open" | "locked" | "settled";

interface SessionInfo {
  id: string;
  phase: SessionPhase;
  openAt: string;
  closeAt: string;
  lockAt: string;
  resolveAt: string;
  nextOpenAt: string;
  anchorTime: string | null;
  anchorBlock: number | null;
  metrics: Record<string, unknown>;
  updatedAt: string | null;
}

interface MarketPayload {
  id: string;
  title: string;
  description: string;
  category: string;
  yesLabel: string;
  noLabel: string;
  stats: {
    currentYes: number;
    currentNo: number;
    userPick: "yes" | "no" | null;
    outcome: "yes" | "no" | null;
    resolvedAt: string | null;
    awarded: boolean;
    awardedAt: string | null;
  };
  previous: {
    sessionId: string;
    outcome: "yes" | "no";
    resolvedAt: string | null;
    awardedAt: string | null;
    winners: number;
    participants: number;
  } | null;
}

interface BaseDailyResponse {
  ok: boolean;
  serverTime: string;
  session: SessionInfo;
  previousSession: {
    id: string;
    phase: SessionPhase | null;
    resolveAt: string | null;
    anchorTime: string | null;
    updatedAt: string | null;
  } | null;
  markets: MarketPayload[];
}

interface ConfirmChoice {
  marketId: string;
  marketTitle: string;
  side: "yes" | "no";
  yesLabel: string;
  noLabel: string;
}

const phaseLabels: Record<SessionPhase, string> = {
  break: "Break window",
  open: "Trading open",
  locked: "Locked for review",
  settled: "Settled",
};

const phaseTarget = (phase: SessionPhase, session: SessionInfo) => {
  if (phase === "break") return session.openAt;
  if (phase === "open") return session.closeAt;
  return session.resolveAt;
};

const formatCountdown = (ms: number) => {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
      2,
      "0"
    )}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const formatSessionDate = (iso: string | null | undefined) => {
  if (!iso) return "--";
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function BaseDailyPredictions() {
  const { address } = useAccount();
  const [data, setData] = useState<BaseDailyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingMarket, setPendingMarket] = useState<string | null>(null);
  const [confirmChoice, setConfirmChoice] = useState<ConfirmChoice | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number>(Date.now());
  const [now, setNow] = useState<number>(Date.now());

  const sessionPhase: SessionPhase = data?.session?.phase ?? "break";
  const sessionTargetIso = data ? phaseTarget(sessionPhase, data.session) : null;

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const query = address ? `?user=${address}` : "";
      const res = await fetch(`/api/base-daily${query}`, { cache: "no-store" });
      const payload = (await res.json()) as BaseDailyResponse;
      if (!res.ok || !payload?.ok) {
        throw new Error(payload && "error" in payload ? String((payload as any).error) : "failed");
      }
      setData(payload);
      setError(null);
      setLastUpdated(Date.now());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      void fetchData();
    }, 45_000);
    return () => window.clearInterval(id);
  }, [fetchData]);

  const countdown = useMemo(() => {
    if (!sessionTargetIso) return null;
    return formatCountdown(new Date(sessionTargetIso).getTime() - now);
  }, [sessionTargetIso, now]);

  const submitPrediction = useCallback(
    async (marketId: string, side: "yes" | "no") => {
      if (!address || !data?.session) return false;
      setPendingMarket(marketId);
      try {
        const res = await fetch("/api/base-daily", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user: address,
            marketId,
            side,
            sessionId: data.session.id,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload?.ok) {
          const message = payload?.message || payload?.error || "Failed to record prediction";
          throw new Error(String(message));
        }
        setData((prev) => {
          if (!prev) return prev;
          const updatedMarkets = prev.markets.map((market) => {
            if (market.id !== marketId) return market;
            return {
              ...market,
              stats: {
                ...market.stats,
                userPick: side,
                currentYes: payload?.tallies?.yes ?? market.stats.currentYes,
                currentNo: payload?.tallies?.no ?? market.stats.currentNo,
              },
            };
          });
          return { ...prev, markets: updatedMarkets };
        });
        setError(null);
        void fetchData();
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to record prediction";
        setError(msg);
        if (/locked|already/i.test(msg)) {
          void fetchData();
        }
        return false;
      } finally {
        setPendingMarket(null);
      }
    },
    [address, data?.session, fetchData]
  );

  const handleConfirmSubmit = useCallback(async () => {
    if (!confirmChoice) return;
    const success = await submitPrediction(confirmChoice.marketId, confirmChoice.side);
    if (success) {
      setConfirmChoice(null);
    }
  }, [confirmChoice, submitPrediction]);

  const sessionStatusColor = sessionPhase === "open"
    ? "rgba(16, 185, 129, 0.9)"
    : sessionPhase === "locked"
      ? "rgba(251, 191, 36, 0.9)"
      : sessionPhase === "settled"
        ? "rgba(129, 140, 248, 0.9)"
        : "rgba(96, 165, 250, 0.9)";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div
        style={{
          background: "rgba(15, 23, 42, 0.72)",
          border: "1px solid rgba(99, 102, 241, 0.25)",
          borderRadius: 18,
          padding: "1.5rem",
          backdropFilter: "blur(10px)",
          boxShadow: "0 20px 45px rgba(15, 23, 42, 0.35)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.65rem", fontWeight: 800, color: "#fff" }}>
              Base Daily Predictors
            </h1>
            <p style={{ margin: "0.35rem 0 0", color: "rgba(226,232,240,0.75)", fontSize: "0.9rem" }}>
              Ten daily Base chain benchmarks. Pick a side, check back after review, and winners claim 1 point.
            </p>
          </div>
          <button
            onClick={() => void fetchData()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "0.6rem 1.1rem",
              borderRadius: 12,
              border: "1px solid rgba(99, 102, 241, 0.4)",
              background: "rgba(99,102,241,0.15)",
              color: "#c7d2fe",
              fontWeight: 600,
              cursor: "pointer",
              fontSize: "0.85rem",
            }}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        </div>

        <div
          style={{
            marginTop: "1.5rem",
            display: "grid",
            gap: "1rem",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          }}
        >
          <div
            style={{
              padding: "1rem",
              borderRadius: 14,
              background: "rgba(30, 41, 59, 0.7)",
              border: "1px solid rgba(99, 102, 241, 0.2)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <span style={{ color: "rgba(148, 163, 184, 0.8)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: 0.6 }}>
              Session
            </span>
            <strong style={{ color: "#fff", fontSize: "1.2rem" }}>{data?.session?.id ?? computeBaseDailySession().sessionId}</strong>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "0.35rem 0.7rem", background: "rgba(255,255,255,0.08)", borderRadius: 999 }}>
              <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: sessionStatusColor }} />
              <span style={{ color: "#e2e8f0", fontSize: "0.8rem", fontWeight: 600 }}>{phaseLabels[sessionPhase]}</span>
            </div>
          </div>
          <div
            style={{
              padding: "1rem",
              borderRadius: 14,
              background: "rgba(30, 41, 59, 0.7)",
              border: "1px solid rgba(99, 102, 241, 0.2)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <span style={{ color: "rgba(148, 163, 184, 0.8)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: 0.6 }}>
              Next event
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#fff" }}>
              <Clock size={16} />
              <strong style={{ fontSize: "1.2rem" }}>{countdown ?? "--:--"}</strong>
            </div>
            <span style={{ color: "rgba(203, 213, 225, 0.7)", fontSize: "0.8rem" }}>
              Ends at {sessionTargetIso ? formatSessionDate(sessionTargetIso) : "pending"}
            </span>
          </div>
          <div
            style={{
              padding: "1rem",
              borderRadius: 14,
              background: "rgba(30, 41, 59, 0.7)",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <span style={{ color: "rgba(148, 163, 184, 0.8)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: 0.6 }}>
              Daily cadence
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#34d399" }}>
              <Zap size={16} />
              <strong style={{ fontSize: "1rem" }}>Closes 5 min early · 10 min break reset</strong>
            </div>
            <span style={{ color: "rgba(203,213,225,0.7)", fontSize: "0.8rem" }}>
              Winners each market earn 1 point automatically after review.
            </span>
          </div>
        </div>
        <div style={{ marginTop: "1rem", color: "rgba(148,163,184,0.7)", fontSize: "0.75rem" }}>
          Last updated {new Date(lastUpdated).toLocaleTimeString()}
        </div>
      </div>

      {error && (
        <div
          style={{
            background: "rgba(248, 113, 113, 0.1)",
            border: "1px solid rgba(248, 113, 113, 0.25)",
            borderRadius: 12,
            padding: "1rem",
            color: "#fecaca",
            fontSize: "0.85rem",
          }}
        >
          {error}
        </div>
      )}

      {!address && (
        <div
          style={{
            background: "rgba(59, 130, 246, 0.15)",
            border: "1px solid rgba(59, 130, 246, 0.3)",
            borderRadius: 12,
            padding: "1rem",
            color: "#bfdbfe",
            fontSize: "0.85rem",
          }}
        >
          Connect your wallet to submit picks for today&apos;s markets.
        </div>
      )}

      {loading && !data && (
        <div style={{ textAlign: "center", padding: "2rem", color: "rgba(226,232,240,0.7)" }}>
          Loading daily markets...
        </div>
      )}

      {data && (
        <div
          style={{
            display: "grid",
            gap: "1rem",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          }}
        >
          {data.markets.map((market) => {
            const yesVotes = market.stats.currentYes;
            const noVotes = market.stats.currentNo;
            const totalVotes = yesVotes + noVotes;
            const yesPct = totalVotes === 0 ? 0 : Math.round((yesVotes / totalVotes) * 100);
            const locked = sessionPhase !== "open";
            const userPick = market.stats.userPick;
            const alreadySubmitted = Boolean(userPick);
            const awaitingOutcome = sessionPhase === "locked" && !market.stats.outcome;
            const resolvedText = market.stats.outcome
              ? `${market.stats.outcome.toUpperCase()} · ${market.stats.awarded ? "Awarded" : "Pending points"}`
              : awaitingOutcome
                ? "Review in progress"
                : "Open";
            const displayResolvedText =
              !market.stats.outcome && alreadySubmitted && !awaitingOutcome
                ? "Prediction locked"
                : resolvedText;

            return (
              <article
                key={market.id}
                style={{
                  background: "rgba(15,23,42,0.7)",
                  border: "1px solid rgba(99, 102, 241, 0.2)",
                  borderRadius: 16,
                  padding: "1.2rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem",
                  boxShadow: "0 18px 40px rgba(15, 23, 42, 0.4)",
                }}
              >
                <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                    <span
                      style={{
                        alignSelf: "flex-start",
                        padding: "0.25rem 0.55rem",
                        borderRadius: 999,
                        background: "rgba(99, 102, 241, 0.18)",
                        border: "1px solid rgba(99,102,241,0.35)",
                        color: "#c7d2fe",
                        fontSize: "0.7rem",
                        fontWeight: 600,
                        letterSpacing: 0.6,
                        textTransform: "uppercase",
                      }}
                    >
                      {market.category}
                    </span>
                    <h2 style={{ margin: 0, color: "#fff", fontSize: "1.1rem", lineHeight: 1.35 }}>
                      {market.title}
                    </h2>
                  </div>
                  {market.stats.outcome && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#34d399", fontSize: "0.75rem", fontWeight: 600 }}>
                      <ShieldCheck size={16} /> Settled
                    </div>
                  )}
                </header>

                <p style={{ margin: 0, color: "rgba(203,213,225,0.8)", fontSize: "0.85rem", lineHeight: 1.5 }}>
                  {market.description}
                </p>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.6rem",
                    padding: "0.75rem",
                    borderRadius: 12,
                    background: "rgba(30, 41, 59, 0.7)",
                    border: "1px solid rgba(148,163,184,0.2)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", color: "rgba(226,232,240,0.8)", fontSize: "0.8rem" }}>
                    <span>YES · {market.yesLabel}</span>
                    <strong>{yesVotes}</strong>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: "rgba(99, 102, 241, 0.2)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${yesPct}%`,
                        background: "linear-gradient(90deg, rgba(99,102,241,0.6), rgba(99,102,241,0.9))",
                        height: "100%",
                      }}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "rgba(226,232,240,0.8)", fontSize: "0.8rem" }}>
                    <span>NO · {market.noLabel}</span>
                    <strong>{noVotes}</strong>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                  {(["yes", "no"] as const).map((side) => {
                    const active = userPick === side;
                    const disabled =
                      !address ||
                      locked ||
                      pendingMarket === market.id ||
                      alreadySubmitted;
                    const label = side === "yes" ? market.yesLabel : market.noLabel;
                    const color = side === "yes" ? "#22c55e" : "#f87171";

                    return (
                      <button
                        key={side}
                        disabled={disabled}
                        onClick={() => {
                          if (disabled) return;
                          setError(null);
                          setConfirmChoice({
                            marketId: market.id,
                            marketTitle: market.title,
                            side,
                            yesLabel: market.yesLabel,
                            noLabel: market.noLabel,
                          });
                        }}
                        style={{
                          padding: "0.85rem 1rem",
                          borderRadius: 12,
                          border: active
                            ? `1px solid ${color}`
                            : "1px solid rgba(148,163,184,0.25)",
                          background: active
                            ? `rgba(${side === "yes" ? "34,197,94" : "248,113,113"},0.12)`
                            : "transparent",
                          color: active ? color : "rgba(226,232,240,0.8)",
                          fontWeight: 600,
                          fontSize: "0.85rem",
                          textTransform: "uppercase",
                          letterSpacing: 0.5,
                          cursor: disabled ? "not-allowed" : "pointer",
                          transition: "all 0.2s",
                        }}
                      >
                        {side.toUpperCase()} · {label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "rgba(148,163,184,0.75)", fontSize: "0.75rem" }}>
                  <span>
                    Your pick:{" "}
                    <strong style={{ color: userPick ? "#f8fafc" : "rgba(148,163,184,0.8)" }}>
                      {userPick ? userPick.toUpperCase() : "—"}
                    </strong>
                  </span>
                  <span>{displayResolvedText}</span>
                </div>

                {market.previous && (
                  <div
                    style={{
                      marginTop: "0.5rem",
                      padding: "0.6rem 0.75rem",
                      borderRadius: 10,
                      background: "rgba(15, 118, 110, 0.15)",
                      border: "1px solid rgba(20, 184, 166, 0.25)",
                      color: "#99f6e4",
                      fontSize: "0.75rem",
                    }}
                  >
                    Prev session {market.previous.sessionId}: {market.previous.outcome.toUpperCase()} ·{" "}
                    {market.previous.winners}/{market.previous.participants || 1} picked correctly
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {confirmChoice && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            zIndex: 1100,
          }}
          onClick={() => {
            if (pendingMarket) return;
            setConfirmChoice(null);
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 420,
              background: "rgba(15,23,42,0.95)",
              border: "1px solid rgba(99,102,241,0.35)",
              borderRadius: 16,
              padding: "1.5rem",
              color: "#e2e8f0",
              boxShadow: "0 18px 48px rgba(15,23,42,0.45)",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>Confirm prediction</h3>
              <button
                onClick={() => {
                  if (pendingMarket) return;
                  setConfirmChoice(null);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "rgba(148,163,184,0.8)",
                  cursor: pendingMarket ? "not-allowed" : "pointer",
                  fontSize: "1.35rem",
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
            <div style={{ fontSize: "0.95rem", lineHeight: 1.6 }}>
              <div style={{ fontWeight: 600, color: "#f8fafc" }}>{confirmChoice.marketTitle}</div>
              <div style={{ marginTop: "0.65rem", color: "rgba(148,163,184,0.85)" }}>
                You&apos;re selecting{" "}
                <span
                  style={{
                    color: confirmChoice.side === "yes" ? "#4ade80" : "#f87171",
                    fontWeight: 700,
                  }}
                >
                  {confirmChoice.side.toUpperCase()}
                </span>{" "}
                ({confirmChoice.side === "yes" ? confirmChoice.yesLabel : confirmChoice.noLabel}).
              </div>
              <div style={{ marginTop: "0.75rem", fontSize: "0.85rem", color: "rgba(203,213,225,0.75)" }}>
                This choice will be locked for the rest of the session.
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
              <button
                onClick={() => {
                  if (pendingMarket) return;
                  setConfirmChoice(null);
                }}
                style={{
                  padding: "0.6rem 1.1rem",
                  borderRadius: 10,
                  border: "1px solid rgba(148,163,184,0.3)",
                  background: "transparent",
                  color: "#cbd5f5",
                  fontWeight: 600,
                  cursor: pendingMarket ? "not-allowed" : "pointer",
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSubmit}
                disabled={pendingMarket === confirmChoice.marketId}
                style={{
                  padding: "0.6rem 1.2rem",
                  borderRadius: 10,
                  border: "1px solid rgba(99,102,241,0.5)",
                  background:
                    pendingMarket === confirmChoice.marketId
                      ? "rgba(99,102,241,0.4)"
                      : "linear-gradient(135deg, #6366f1, #8b5cf6)",
                  color: "#fff",
                  fontWeight: 700,
                  cursor: pendingMarket === confirmChoice.marketId ? "not-allowed" : "pointer",
                }}
              >
                {pendingMarket === confirmChoice.marketId ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
