import type { ToastOptions, ToastType, Auction, Bid } from "./types";
import {
  shortenAddress,
  formatCountdown,
  formatAmount,
  formatTimestamp,
  getAuctionStatus,
  STATUS_LABEL,
  STATUS_CLASS,
} from "./utils";

// ─── Toast ────────────────────────────────────────────────────────────────────

const TOAST_ICONS: Record<ToastType, string> = {
  loading: `<div class="spinner"></div>`,
  success: "✅",
  error:   "❌",
};

export function showToast(opts: ToastOptions): HTMLElement {
  const container = document.getElementById("toast-container")!;
  const el = document.createElement("div");
  el.className = `toast ${opts.type}`;
  el.innerHTML = `
    <span class="toast-icon">${TOAST_ICONS[opts.type]}</span>
    <span class="toast-msg">${opts.message}</span>
  `;
  container.appendChild(el);
  const duration = opts.duration ?? 4000;
  if (duration > 0) setTimeout(() => el.remove(), duration);
  return el;
}

// ─── Auction Card ─────────────────────────────────────────────────────────────

export function renderAuctionCard(auction: Auction): string {
  const status = getAuctionStatus(auction);
  return `
    <div class="auction-card" data-id="${auction.auction_id}">
      <div class="card-id">AUCTION #${auction.auction_id}</div>
      <div class="card-title">${auction.item_name}</div>
      <div class="card-bid">
        <div class="bid-amount">${formatAmount(auction.highest_bid)}</div>
        <div class="bid-label">stroops — highest bid</div>
      </div>
      <div class="card-seller">
        Seller: <span class="mono">${shortenAddress(auction.seller)}</span>
      </div>
      <div class="card-meta">
        <span class="status-badge ${STATUS_CLASS[status]}">${STATUS_LABEL[status]}</span>
        <span class="countdown" data-end="${auction.end_time}">
          ${formatCountdown(auction.end_time)}
        </span>
      </div>
    </div>
  `;
}

// ─── Modal Content ────────────────────────────────────────────────────────────

export function renderModalContent(auction: Auction, history: Bid[]): string {
  const status  = getAuctionStatus(auction);
  const isEnded = status === "ended";

  const historyHtml = history.length === 0
    ? `<p class="muted small">No bids placed yet.</p>`
    : history.map((b, i) => `
        <div class="bid-row">
          <div>
            <div class="bid-row-num">#${i + 1}</div>
            <div class="bid-row-addr mono">${shortenAddress(b.bidder)}</div>
          </div>
          <div class="bid-row-amt">${formatAmount(b.amount)}</div>
        </div>
      `).join("");

  const bidFormHtml = status === "live" ? `
    <div class="field">
      <label>Place Bid (stroops)</label>
      <div class="bid-input-row">
        <input id="modal-bid-amount" type="number"
               placeholder="Min: ${Number(auction.highest_bid) + 1}"
               min="${Number(auction.highest_bid) + 1}"/>
        <button class="btn btn-primary"
                data-action="bid"
                data-auction-id="${auction.auction_id}">Bid →</button>
      </div>
    </div>
  ` : "";

  const finalizeHtml = isEnded ? `
    <button class="btn btn-secondary"
            data-action="finalize"
            data-auction-id="${auction.auction_id}">
      Finalize Auction →
    </button>
  ` : "";

  return `
    <h2>${auction.item_name}</h2>
    <div class="modal-id">
      AUCTION #${auction.auction_id}
      &nbsp;·&nbsp;
      <span class="status-badge ${STATUS_CLASS[status]}">${STATUS_LABEL[status]}</span>
    </div>

    <div class="detail-row">
      <span class="detail-key">Highest Bid</span>
      <span class="detail-val highlight">${formatAmount(auction.highest_bid)} stroops</span>
    </div>
    <div class="detail-row">
      <span class="detail-key">Highest Bidder</span>
      <span class="detail-val mono">${shortenAddress(auction.highest_bidder)}</span>
    </div>
    <div class="detail-row">
      <span class="detail-key">Seller</span>
      <span class="detail-val mono">${shortenAddress(auction.seller)}</span>
    </div>
    <div class="detail-row">
      <span class="detail-key">End Time</span>
      <span class="detail-val">${formatTimestamp(auction.end_time)}</span>
    </div>
    <div class="detail-row">
      <span class="detail-key">Time Remaining</span>
      <span class="detail-val" id="modal-countdown">${formatCountdown(auction.end_time)}</span>
    </div>

    <div class="bid-history">
      <h3>Bid History (${history.length})</h3>
      ${historyHtml}
    </div>

    <div class="modal-actions">
      ${bidFormHtml}
      ${finalizeHtml}
    </div>
  `;
}

// ─── Live Countdown Tick ──────────────────────────────────────────────────────

export function startCountdownTicker(): void {
  setInterval(() => {
    document.querySelectorAll<HTMLElement>("[data-end]").forEach((el) => {
      const end = BigInt(el.dataset.end ?? "0");
      el.textContent = formatCountdown(end);
    });
    const mc = document.getElementById("modal-countdown");
    const modal = document.getElementById("auction-modal");
    if (mc && modal?.classList.contains("open")) {
      const end = BigInt(mc.dataset.end ?? "0");
      mc.textContent = formatCountdown(end);
    }
  }, 1000);
}
