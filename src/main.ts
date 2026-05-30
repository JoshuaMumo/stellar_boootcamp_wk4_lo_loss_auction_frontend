import { Keypair } from "@stellar/stellar-sdk";
import { validateConfig } from "./config";
import {
  createAuction,
  placeBid,
  finalizeAuction,
  getAuction,
  getBidHistory,
  getAllAuctions,
  getAuctionCount,
  server,
} from "./sdk";
import { showToast, renderAuctionCard, renderModalContent, startCountdownTicker } from "./ui";
import { keypairFromSecret, shortenAddress, getAuctionStatus } from "./utils";
import type { Auction } from "./types";

// ─── State ────────────────────────────────────────────────────────────────────

let connectedKeypair: Keypair | null = null;

// ─── DOM References ───────────────────────────────────────────────────────────

const $  = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const secretKeyInput     = $<HTMLInputElement>("secret-key");
const walletStatus       = $<HTMLSpanElement>("wallet-status");
const auctionGrid        = $<HTMLDivElement>("auction-grid");
const auctionSubtitle    = $<HTMLParagraphElement>("auction-subtitle");
const statTotal          = $<HTMLDivElement>("stat-total");
const statActive         = $<HTMLDivElement>("stat-active");
const statFinalized      = $<HTMLDivElement>("stat-finalized");
const auctionModal       = $<HTMLDivElement>("auction-modal");
const modalContent       = $<HTMLDivElement>("modal-content");
const pageLoader         = $<HTMLDivElement>("page-loader");

// ─── Wallet ───────────────────────────────────────────────────────────────────

function connectWallet(): void {
  const sk = secretKeyInput.value.trim();
  try {
    connectedKeypair = keypairFromSecret(sk);
    walletStatus.textContent = shortenAddress(connectedKeypair.publicKey());
    walletStatus.style.color = "var(--accent)";
    showToast({
      message: `Connected: ${shortenAddress(connectedKeypair.publicKey())}`,
      type: "success",
    });
  } catch (e: unknown) {
    showToast({ message: (e as Error).message, type: "error" });
  }
}

function requireKeypair(fieldId?: string): Keypair {
  // prefer a field-specific secret key over the header input
  const fieldEl = fieldId
    ? document.getElementById(fieldId) as HTMLInputElement | null
    : null;
  const sk = fieldEl?.value.trim() || secretKeyInput.value.trim();
  if (!sk) throw new Error("Enter your secret key first");
  return keypairFromSecret(sk);
}

// ─── Load Auctions ────────────────────────────────────────────────────────────

async function loadAuctions(): Promise<void> {
  auctionSubtitle.textContent = "Loading…";
  auctionGrid.innerHTML = "";

  try {
    const auctions = await getAllAuctions();
    const active    = auctions.filter(a => getAuctionStatus(a) === "live").length;
    const finalized = auctions.filter(a => a.is_finalized).length;

    statTotal.textContent    = String(auctions.length);
    statActive.textContent   = String(active);
    statFinalized.textContent = String(finalized);

    auctionSubtitle.textContent =
      `${auctions.length} auction${auctions.length !== 1 ? "s" : ""} found`;

    if (auctions.length === 0) {
      auctionGrid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🏷️</div>
          <h3>No auctions yet</h3>
          <p>Create the first one using the Create Auction tab.</p>
        </div>`;
    } else {
      auctionGrid.innerHTML = auctions.map(renderAuctionCard).join("");
      // wire up card click → open modal
      auctionGrid.querySelectorAll<HTMLElement>(".auction-card").forEach((card) => {
        card.addEventListener("click", () => {
          const id = BigInt(card.dataset.id ?? "0");
          openModal(id);
        });
      });
    }
  } catch (e: unknown) {
    auctionSubtitle.textContent = "Failed to load auctions";
    showToast({ message: `Load failed: ${(e as Error).message}`, type: "error" });
  }
}

// ─── Modal ────────────────────────────────────────────────────────────────────

async function openModal(auctionId: bigint): Promise<void> {
  auctionModal.classList.add("open");
  modalContent.innerHTML = `
    <div class="modal-loading">
      <div class="big-spinner"></div>
      <p>Loading auction #${auctionId}…</p>
    </div>`;

  try {
    const [auction, history] = await Promise.all([
      getAuction(auctionId),
      getBidHistory(auctionId),
    ]);

    modalContent.innerHTML = renderModalContent(auction, history);

    // wire up bid button
    modalContent.querySelector<HTMLButtonElement>("[data-action='bid']")
      ?.addEventListener("click", () => handleModalBid(auctionId));

    // wire up finalize button
    modalContent.querySelector<HTMLButtonElement>("[data-action='finalize']")
      ?.addEventListener("click", () => handleModalFinalize(auctionId));

  } catch (e: unknown) {
    modalContent.innerHTML = `
      <p style="color:var(--error)">Failed to load: ${(e as Error).message}</p>`;
  }
}

function closeModal(): void {
  auctionModal.classList.remove("open");
}

// ─── Create Auction ───────────────────────────────────────────────────────────

async function handleCreateAuction(): Promise<void> {
  const item    = ($<HTMLInputElement>("create-item")).value.trim();
  const hours   = Number(($<HTMLInputElement>("create-duration")).value);
  const secret  = ($<HTMLInputElement>("create-secret")).value.trim();

  if (!item)   { showToast({ message: "Enter an item name", type: "error" }); return; }
  if (!hours)  { showToast({ message: "Enter a valid duration", type: "error" }); return; }
  if (!secret) { showToast({ message: "Enter your secret key", type: "error" }); return; }

  let keypair: Keypair;
  try { keypair = keypairFromSecret(secret); }
  catch (e: unknown) { showToast({ message: (e as Error).message, type: "error" }); return; }

  const t = showToast({ message: "Creating auction on Stellar…", type: "loading", duration: 0 });
  try {
    const id = await createAuction(keypair, item, hours * 3600);
    t.remove();
    showToast({ message: `Auction #${id} created!`, type: "success", duration: 6000 });
    ($<HTMLInputElement>("create-item")).value     = "";
    ($<HTMLInputElement>("create-duration")).value = "24";
    await loadAuctions();
    switchTab("auctions");
  } catch (e: unknown) {
    t.remove();
    showToast({ message: `Failed: ${(e as Error).message}`, type: "error" });
  }
}

// ─── Place Bid (from modal) ───────────────────────────────────────────────────

async function handleModalBid(auctionId: bigint): Promise<void> {
  const amountInput = document.getElementById("modal-bid-amount") as HTMLInputElement;
  const amount = BigInt(amountInput.value || "0");

  if (amount <= 0n) { showToast({ message: "Enter a bid amount", type: "error" }); return; }

  let keypair: Keypair;
  try { keypair = requireKeypair(); }
  catch (e: unknown) { showToast({ message: (e as Error).message, type: "error" }); return; }

  const t = showToast({
    message: `Approving token spend then placing bid…`,
    type: "loading",
    duration: 0,
  });
  try {
    await placeBid(keypair, auctionId, amount);
    t.remove();
    showToast({ message: "Bid placed successfully!", type: "success", duration: 6000 });
    await Promise.all([openModal(auctionId), loadAuctions()]);
  } catch (e: unknown) {
    t.remove();
    showToast({ message: `Bid failed: ${(e as Error).message}`, type: "error" });
  }
}

// ─── Finalize (from modal) ────────────────────────────────────────────────────

async function handleModalFinalize(auctionId: bigint): Promise<void> {
  let keypair: Keypair;
  try { keypair = requireKeypair(); }
  catch (e: unknown) { showToast({ message: (e as Error).message, type: "error" }); return; }

  const t = showToast({
    message: `Finalizing auction #${auctionId}…`,
    type: "loading",
    duration: 0,
  });
  try {
    await finalizeAuction(keypair, auctionId);
    t.remove();
    showToast({ message: "Auction finalized!", type: "success", duration: 6000 });
    closeModal();
    await loadAuctions();
  } catch (e: unknown) {
    t.remove();
    showToast({ message: `Finalize failed: ${(e as Error).message}`, type: "error" });
  }
}

// ─── Finalize panel ───────────────────────────────────────────────────────────

async function handleFinalize(): Promise<void> {
  const id     = BigInt(($<HTMLInputElement>("finalize-id")).value || "0");
  const secret = ($<HTMLInputElement>("finalize-secret")).value.trim();

  if (!id)     { showToast({ message: "Enter an auction ID", type: "error" }); return; }
  if (!secret) { showToast({ message: "Enter your secret key", type: "error" }); return; }

  let keypair: Keypair;
  try { keypair = keypairFromSecret(secret); }
  catch (e: unknown) { showToast({ message: (e as Error).message, type: "error" }); return; }

  const t = showToast({
    message: `Finalizing auction #${id}…`,
    type: "loading",
    duration: 0,
  });
  try {
    await finalizeAuction(keypair, id);
    t.remove();
    showToast({ message: `Auction #${id} finalized!`, type: "success", duration: 6000 });
    await loadAuctions();
  } catch (e: unknown) {
    t.remove();
    showToast({ message: `Failed: ${(e as Error).message}`, type: "error" });
  }
}

// ─── Lookup panel ─────────────────────────────────────────────────────────────

async function handleLookup(): Promise<void> {
  const id = BigInt(($<HTMLInputElement>("lookup-id")).value || "0");
  const resultEl = $<HTMLDivElement>("lookup-result");
  resultEl.innerHTML = `<div class="muted small">Loading…</div>`;

  try {
    const auction = await getAuction(id);
    const status  = getAuctionStatus(auction);
    const statusCls = status === "live"
      ? "status-active" : status === "ended" ? "status-ended" : "status-finalized";

    resultEl.innerHTML = `
      <div class="lookup-box">
        <div class="lookup-title">${auction.item_name}</div>
        <div class="lookup-row">
          <span class="muted">Status</span>
          <span class="status-badge ${statusCls}">${status}</span>
        </div>
        <div class="lookup-row">
          <span class="muted">Highest Bid</span>
          <span class="mono accent">${Number(auction.highest_bid).toLocaleString()}</span>
        </div>
        <button class="btn btn-secondary"
                style="margin-top:12px;font-size:11px;padding:8px"
                id="lookup-open-btn">View Full Details →</button>
      </div>`;

    document.getElementById("lookup-open-btn")
      ?.addEventListener("click", () => openModal(id));
  } catch {
    resultEl.innerHTML = `<div class="error small">Auction not found</div>`;
  }
}

// ─── Tab switching ────────────────────────────────────────────────────────────

function switchTab(name: string): void {
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  document.getElementById(`panel-${name}`)?.classList.add("active");
  document.querySelector<HTMLButtonElement>(`[data-tab="${name}"]`)?.classList.add("active");
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────

function wireEvents(): void {
  // wallet connect
  $<HTMLButtonElement>("connect-btn").addEventListener("click", connectWallet);
  secretKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") connectWallet();
  });

  // tabs
  document.querySelectorAll<HTMLButtonElement>(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab!));
  });

  // refresh
  $<HTMLButtonElement>("refresh-btn").addEventListener("click", loadAuctions);

  // create auction
  $<HTMLButtonElement>("create-btn").addEventListener("click", handleCreateAuction);

  // finalize panel
  $<HTMLButtonElement>("finalize-btn").addEventListener("click", handleFinalize);

  // lookup panel
  $<HTMLButtonElement>("lookup-btn").addEventListener("click", handleLookup);

  // modal close
  $<HTMLButtonElement>("modal-close-btn").addEventListener("click", closeModal);
  auctionModal.addEventListener("click", (e) => {
    if (e.target === auctionModal) closeModal();
  });
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  validateConfig();
  wireEvents();
  startCountdownTicker();

  try {
    await server.getLatestLedger();
    await loadAuctions();
  } catch {
    showToast({
      message: "Could not connect to Stellar Testnet. Check your network.",
      type: "error",
    });
  } finally {
    pageLoader.classList.add("hidden");
    setTimeout(() => pageLoader.remove(), 500);
  }
}

init();
