// ─── Contract Types ───────────────────────────────────────────────────────────
// These mirror the Rust structs defined in storage.rs

export interface Auction {
  auction_id: bigint;
  item_name: string;
  seller: string;
  highest_bidder: string | null;
  highest_bid: bigint;
  end_time: bigint;
  is_active: boolean;
  is_finalized: boolean;
}

export interface Bid {
  bidder: string;
  amount: bigint;
  timestamp: bigint;
}

// ─── UI State Types ───────────────────────────────────────────────────────────

export type ToastType = "loading" | "success" | "error";

export interface ToastOptions {
  message: string;
  type: ToastType;
  duration?: number; // ms — 0 means persistent until manually removed
}

export type AuctionStatus = "live" | "ended" | "finalized";
