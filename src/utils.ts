import { Keypair } from "@stellar/stellar-sdk";
import type { Auction, AuctionStatus } from "./types";

// ─── Address ──────────────────────────────────────────────────────────────────

export function shortenAddress(addr: string | null): string {
  if (!addr) return "None";
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

// ─── Time ─────────────────────────────────────────────────────────────────────

export function formatCountdown(endTime: bigint): string {
  const now = BigInt(Math.floor(Date.now() / 1000));
  const diff = endTime - now;
  if (diff <= 0n) return "Ended";
  const h = diff / 3600n;
  const m = (diff % 3600n) / 60n;
  const s = diff % 60n;
  if (h > 0n) return `${h}h ${m}m`;
  return `${m}m ${s}s`;
}

export function formatTimestamp(ts: bigint): string {
  return new Date(Number(ts) * 1000).toLocaleString();
}

// ─── Numbers ──────────────────────────────────────────────────────────────────

export function formatAmount(amount: bigint): string {
  return Number(amount).toLocaleString();
}

// ─── Auction Status ───────────────────────────────────────────────────────────

export function getAuctionStatus(auction: Auction): AuctionStatus {
  if (auction.is_finalized) return "finalized";
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (auction.end_time < now) return "ended";
  return "live";
}

export const STATUS_LABEL: Record<AuctionStatus, string> = {
  live:      "Live",
  ended:     "Ended",
  finalized: "Finalized",
};

export const STATUS_CLASS: Record<AuctionStatus, string> = {
  live:      "status-active",
  ended:     "status-ended",
  finalized: "status-finalized",
};

// ─── Keypair ──────────────────────────────────────────────────────────────────

export function keypairFromSecret(secret: string): Keypair {
  if (!secret.startsWith("S")) {
    throw new Error("Secret key must start with S");
  }
  return Keypair.fromSecret(secret);
}
