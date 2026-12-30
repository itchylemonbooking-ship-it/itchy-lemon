// Private STORE architecture in protected production and preview. This module never enables a purchase.
// Paid legacy MUSIC SKUs retain their original price and delivery rights.
// A future launch requires explicit approval and server-side product/rights/terms/delivery validation.
export const expansionPreview = ["main", "preview/store-collection-labels-20261230", "preview/store-chemtrails-20261228", "preview/store-expansion-20261221", "preview/store-polish-20261221", "preview/store-cart-alignment-20261221", "preview/store-bundles-20261222", "preview/store-merch-lifestyle-20261222", "preview/merch-release-products-20261222", "preview/merch-full-galleries-20261222"].includes(process.env.CF_PAGES_BRANCH ?? "");
export type DigitalPackDraft = {
  id: string;
  kind: "collection" | "sample-pack" | "free-pack";
  title: string;
  description: string;
  artwork: string | null;
  demoAudio: string | null;
  contents: string[];
  formats: string[];
  bpm: string | null;
  keys: string | null;
  licence: string | null;
  priceCents: number | null;
  proposedPriceCents: number | null;
  checkoutSku: string | null;
  rightsValidated: boolean;
  deliveryValidated: boolean;
  checkoutValidated: boolean;
};
export const collectionTracks = ["amsterdam", "blasted", "wideopen", "inmyveins", "chemtrails"] as const;
export const collection2026: DigitalPackDraft = {
  id: "collection-2026", kind: "collection", title: "2026 Collection",
  description: "Five original releases. One collection.",
  artwork: null, demoAudio: null,
  contents: ["Amsterdam", "Blasted", "Wide Open", "In My Veins", "CHEMTRAILS"],
  formats: ["WAV", "MP3 320 kbps"], bpm: null, keys: null, licence: null,
  priceCents: 599, proposedPriceCents: null, checkoutSku: "collection:2026-v2",
  rightsValidated: false, deliveryValidated: false, checkoutValidated: false,
};
// Real packs are added here only after files, cover, demo, inventory and licence exist.
// No fabricated samples, titles, previews, claims, prices or checkout links.
export const samplePackDrafts: DigitalPackDraft[] = [];
export const samplePackTemplate: DigitalPackDraft = {
  id: "sample-pack-template", kind: "sample-pack", title: "Sample Pack",
  description: "Product layout awaiting the first approved sample pack.",
  artwork: null, demoAudio: null, contents: [], formats: [], bpm: null, keys: null,
  licence: null, priceCents: null, proposedPriceCents: null, checkoutSku: null,
  rightsValidated: false, deliveryValidated: false, checkoutValidated: false,
};
// Prepared for a future consent-based acquisition offer; no subscription or download enabled.
export const freePackDrafts: DigitalPackDraft[] = [];
