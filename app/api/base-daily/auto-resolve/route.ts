"use server";

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/db";
import {
  BASE_DAILY_MARKETS,
  computeBaseDailySession,
  previousSessionId,
  isValidSessionId,
  parseSessionId,
  TEST_MODE,
  SESSION_BREAK_MINUTES,
  SESSION_MS,
} from "@/lib/baseDaily";

const ALCHEMY_API_KEY = process.env.ALCHEMY_API_KEY || "";
const BASE_MAINNET_RPC = `https://base-mainnet.g.alchemy.com/v2/${ALCHEMY_API_KEY}`;
const ADMIN_KEY =
  process.env.BASE_DAILY_ADMIN_KEY ||
  process.env.ADMIN_API_KEY ||
  process.env.API_ADMIN_KEY ||
  "";

interface BaseMetrics {
  activeAddresses: number;
  totalTransactions: number;
  avgGasPrice: number; // in gwei
  dexVolume: number; // in USD (approximate)
  netBridgeInflow: number; // in USD (approximate)
  newContracts: number;
  nftMints: number;
  avgConfirmationTime: number; // in seconds
  tvlChange: number; // percentage change (approximate)
  gasSavings: number; // percentage savings vs L1 (approximate)
}

/**
 * Alchemy RPC helper
 */
async function alchemyRpc(method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(BASE_MAINNET_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`Alchemy RPC failed: ${response.status}`);
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(`Alchemy RPC error: ${data.error.message}`);
  }

  return data.result;
}

/**
 * Get block number for a timestamp
 */
async function getBlockNumberForTimestamp(timestamp: number): Promise<number> {
  try {
    // Use eth_getBlockByNumber with latest, then binary search if needed
    // For simplicity, we'll use a heuristic: Base produces ~2 blocks/second
    const latestBlock = (await alchemyRpc("eth_blockNumber", [])) as string;
    const latestBlockNum = parseInt(latestBlock, 16);
    const latestBlockData = (await alchemyRpc("eth_getBlockByNumber", [
      latestBlock,
      false,
    ])) as { timestamp: string } | null;

    if (latestBlockData) {
      const latestTimestamp = parseInt(latestBlockData.timestamp, 16);
      const timeDiff = latestTimestamp - timestamp;
      const blocksDiff = Math.floor(timeDiff / 2); // ~2 seconds per block
      return Math.max(0, latestBlockNum - blocksDiff);
    }
    return latestBlockNum;
  } catch (error) {
    console.error("[auto-resolve] Error getting block number:", error);
    return 0;
  }
}

/**
 * Fetch Base blockchain metrics for a session
 */
async function fetchBaseMetrics(
  sessionStart: Date,
  sessionEnd: Date
): Promise<BaseMetrics> {
  console.log(
    `[auto-resolve] Fetching Base metrics from ${sessionStart.toISOString()} to ${sessionEnd.toISOString()}`
  );

  const startTimestamp = Math.floor(sessionStart.getTime() / 1000);
  const endTimestamp = Math.floor(sessionEnd.getTime() / 1000);

  try {
    // Get block numbers for time range
    const startBlock = await getBlockNumberForTimestamp(startTimestamp);
    const endBlock = await getBlockNumberForTimestamp(endTimestamp);
    const startBlockHex = `0x${startBlock.toString(16)}`;
    const endBlockHex = `0x${endBlock.toString(16)}`;

    console.log(
      `[auto-resolve] Block range: ${startBlock} (${startBlockHex}) to ${endBlock} (${endBlockHex})`
    );

    // Fetch transfers in the time range
    const transfersResult = (await alchemyRpc("alchemy_getAssetTransfers", [
      {
        fromBlock: startBlockHex,
        toBlock: endBlockHex,
        category: ["external", "erc20", "erc721", "erc1155"],
        withMetadata: true,
        maxCount: "0x3e8", // 1000 transfers per page
      },
    ])) as { transfers?: Array<{ from?: string; to?: string; category?: string; metadata?: { blockTimestamp?: string } }>; pageKey?: string };

    const allTransfers = transfersResult.transfers || [];
    const uniqueAddresses = new Set<string>();
    let totalTransactions = 0;
    let nftMints = 0;
    let newContracts = 0;

    // Process transfers
    for (const transfer of allTransfers) {
      if (transfer.from && transfer.from !== "0x0000000000000000000000000000000000000000") {
        uniqueAddresses.add(transfer.from.toLowerCase());
      }
      if (transfer.to && transfer.to !== "0x0000000000000000000000000000000000000000") {
        uniqueAddresses.add(transfer.to.toLowerCase());
      }

      if (transfer.category === "external") {
        totalTransactions++;
      }

      if (transfer.category === "erc721" || transfer.category === "erc1155") {
        // Check if it's a mint (from zero address)
        if (transfer.from === "0x0000000000000000000000000000000000000000") {
          nftMints++;
        }
      }

      // Contract creation detection (simplified - would need to check contract creation transactions)
      if (transfer.to === null || transfer.to === undefined) {
        newContracts++;
      }
    }

    // Fetch gas prices from recent blocks
    let totalGasPrice = 0;
    let gasPriceCount = 0;
    const avgGasPrice = 0.2; // Default fallback

    try {
      // Get latest block to check gas price
      const latestBlock = (await alchemyRpc("eth_getBlockByNumber", [
        "latest",
        false,
      ])) as { gasUsed?: string; baseFeePerGas?: string } | null;

      if (latestBlock?.baseFeePerGas) {
        const baseFee = parseInt(latestBlock.baseFeePerGas, 16);
        const baseFeeGwei = baseFee / 1e9; // Convert to gwei
        totalGasPrice += baseFeeGwei;
        gasPriceCount++;
      }
    } catch (error) {
      console.warn("[auto-resolve] Error fetching gas price:", error);
    }

    const finalAvgGasPrice =
      gasPriceCount > 0 ? totalGasPrice / gasPriceCount : avgGasPrice;

    // For metrics that require external APIs, use approximations or placeholders
    // In production, you'd integrate with:
    // - DEX APIs (Uniswap, etc.) for volume
    // - Bridge APIs for bridge data
    // - DeFiLlama or similar for TVL
    // - Ethereum gas price APIs for comparison

    const metrics: BaseMetrics = {
      activeAddresses: uniqueAddresses.size,
      totalTransactions: totalTransactions + allTransfers.length, // Approximate
      avgGasPrice: finalAvgGasPrice,
      dexVolume: 0, // TODO: Integrate with DEX APIs
      netBridgeInflow: 0, // TODO: Integrate with bridge APIs
      newContracts: newContracts, // Approximate
      nftMints: nftMints,
      avgConfirmationTime: 2, // Base typically confirms in ~2 seconds
      tvlChange: 0, // TODO: Integrate with DeFi APIs
      gasSavings: 95, // Base typically saves ~95% vs L1
    };

    console.log(`[auto-resolve] Metrics fetched:`, {
      activeAddresses: metrics.activeAddresses,
      totalTransactions: metrics.totalTransactions,
      avgGasPrice: metrics.avgGasPrice,
      nftMints: metrics.nftMints,
    });

    return metrics;
  } catch (error) {
    console.error("[auto-resolve] Error fetching Base metrics:", error);
    // Return default metrics on error
    return {
      activeAddresses: 0,
      totalTransactions: 0,
      avgGasPrice: 0.2,
      dexVolume: 0,
      netBridgeInflow: 0,
      newContracts: 0,
      nftMints: 0,
      avgConfirmationTime: 2,
      tvlChange: 0,
      gasSavings: 95,
    };
  }
}

/**
 * Determine outcome for a market based on metrics
 */
function determineOutcome(marketId: string, metrics: BaseMetrics): boolean | null {
  switch (marketId) {
    case "active-addresses":
      return metrics.activeAddresses >= 50000;
    case "total-transactions":
      return metrics.totalTransactions > 2_000_000;
    case "avg-gas-price":
      return metrics.avgGasPrice <= 0.2;
    case "dex-volume":
      // Would need DEX API integration
      return null;
    case "net-bridge":
      // Would need bridge API integration
      return null;
    case "new-contracts":
      return metrics.newContracts >= 200;
    case "nft-mints":
      return metrics.nftMints > 20_000;
    case "average-confirmation":
      return metrics.avgConfirmationTime < 30;
    case "tvl-growth":
      // Would need DeFi API integration
      return null;
    case "gas-savings":
      return metrics.gasSavings > 95;
    default:
      return null;
  }
}

/**
 * Resolve a single market by calling the resolve endpoint
 */
async function resolveMarket(
  sessionId: string,
  marketId: string,
  outcome: boolean
): Promise<{ success: boolean; awardedCount?: number; error?: string }> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const response = await fetch(`${baseUrl}/api/base-daily/resolve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-key": ADMIN_KEY,
      },
      body: JSON.stringify({
        sessionId,
        marketId,
        outcome: outcome ? "yes" : "no",
      }),
    });

    const data = await response.json();

    if (!response.ok || !data.ok) {
      return {
        success: false,
        error: data.error || data.message || "Unknown error",
      };
    }

    return {
      success: true,
      awardedCount: data.awardedCount || 0,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function POST(req: NextRequest) {
  if (!supabaseAdmin) {
    return NextResponse.json(
      { ok: false, error: "supabase_not_configured" },
      { status: 500 }
    );
  }

  if (!ALCHEMY_API_KEY) {
    return NextResponse.json(
      { ok: false, error: "alchemy_not_configured" },
      { status: 500 }
    );
  }

  // Allow internal calls from Vercel cron (check for cron secret) or admin key
  const adminKey =
    req.headers.get("x-admin-key") ||
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  
  const cronSecret = req.headers.get("x-cron-secret");
  const expectedCronSecret = process.env.CRON_SECRET || "";

  // Check if request is from Vercel's internal network (cron jobs)
  const userAgent = req.headers.get("user-agent") || "";
  const isVercelCron = userAgent.includes("vercel-cron") || 
                       req.headers.get("x-vercel-cron") === "1";

  // Allow if admin key matches OR if cron secret matches OR if it's a Vercel cron job
  const isAuthorized =
    (ADMIN_KEY && adminKey === ADMIN_KEY) ||
    (expectedCronSecret && cronSecret === expectedCronSecret) ||
    isVercelCron;

  if (!isAuthorized) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    let sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";

    const session = computeBaseDailySession();

    // If no sessionId provided, use the previous session (the one that just closed)
    if (!sessionId || !isValidSessionId(sessionId)) {
      sessionId = previousSessionId(session.sessionId);
    }

    if (!isValidSessionId(sessionId)) {
      return NextResponse.json(
        { ok: false, error: "invalid_session" },
        { status: 400 }
      );
    }

    // Check if session already has outcomes and if points were already awarded
    const { data: existingOutcomes } = await supabaseAdmin
      .from("base_daily_outcomes")
      .select("market_id, awarded")
      .eq("session_id", sessionId);

    const resolvedMarkets = new Set(
      (existingOutcomes || []).map((o) => o.market_id)
    );
    const awardedMarkets = new Set(
      (existingOutcomes || []).filter((o) => o.awarded).map((o) => o.market_id)
    );

    // If all markets are already resolved AND awarded, skip entirely
    if (
      resolvedMarkets.size >= BASE_DAILY_MARKETS.length &&
      awardedMarkets.size >= BASE_DAILY_MARKETS.length
    ) {
      console.log(
        `[auto-resolve] Session ${sessionId} already fully resolved and awarded (${awardedMarkets.size}/${BASE_DAILY_MARKETS.length} markets)`
      );
      return NextResponse.json({
        ok: true,
        sessionId,
        skipped: true,
        reason: "already_resolved_and_awarded",
        resolvedMarkets: resolvedMarkets.size,
        awardedMarkets: awardedMarkets.size,
        totalMarkets: BASE_DAILY_MARKETS.length,
      });
    }

    // Parse session dates
    const sessionDate = parseSessionId(sessionId);
    if (!sessionDate) {
      return NextResponse.json(
        { ok: false, error: "invalid_session_date" },
        { status: 400 }
      );
    }

    // Calculate session time range based on TEST_MODE or production
    const sessionStart = new Date(sessionDate);
    if (TEST_MODE) {
      // For TEST_MODE, sessionDate is the bucket start, add break time to get open time
      sessionStart.setUTCMinutes(sessionStart.getUTCMinutes() + SESSION_BREAK_MINUTES);
    } else {
      // For production, sessions open 10 minutes after midnight
      sessionStart.setUTCHours(0, SESSION_BREAK_MINUTES, 0, 0);
    }

    const sessionEnd = new Date(sessionStart.getTime() + SESSION_MS);

    console.log(
      `[auto-resolve] Starting auto-resolution for session ${sessionId}`
    );

    // Fetch Base blockchain metrics
    const metrics = await fetchBaseMetrics(sessionStart, sessionEnd);

    // Resolve each market
    const results = await Promise.all(
      BASE_DAILY_MARKETS.map(async (market) => {
        // Skip if already resolved AND awarded
        if (resolvedMarkets.has(market.id) && awardedMarkets.has(market.id)) {
          return {
            marketId: market.id,
            skipped: true,
            reason: "already_resolved_and_awarded",
          };
        }
        
        // If resolved but not awarded yet, still try to award (in case award failed before)
        // The award function will check base_daily_settlements to prevent duplicates

        const outcome = determineOutcome(market.id, metrics);

        if (outcome === null) {
          return {
            marketId: market.id,
            skipped: true,
            reason: "cannot_determine",
          };
        }

        const result = await resolveMarket(sessionId, market.id, outcome);

        return {
          marketId: market.id,
          outcome: outcome ? "yes" : "no",
          success: result.success,
          awardedCount: result.awardedCount,
          error: result.error,
        };
      })
    );

    const successful = results.filter((r) => r.success).length;
    const skipped = results.filter((r) => r.skipped).length;
    const failed = results.filter((r) => !r.success && !r.skipped).length;

    return NextResponse.json({
      ok: true,
      sessionId,
      metrics,
      results,
      summary: {
        successful,
        skipped,
        failed,
        total: BASE_DAILY_MARKETS.length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[auto-resolve] Error:", message);
    return NextResponse.json(
      { ok: false, error: "internal_error", message },
      { status: 500 }
    );
  }
}

