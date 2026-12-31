/**
 * Single source of truth for brand identity & commercial defaults.
 * Rename your brand here once finalized — updates across the entire platform.
 */
export const BRAND = {
  name: 'KORA GOODS',
  shortMark: 'KORA',
  namePendingNote: 'Working brand name — editable in src/config/brand.ts',
  taglineLines: [
    'WHITE-LABEL FITNESS & WELLNESS KITS',
    'CUSTOM LOGO · GST BILLING · INDIA',
  ],
  location: 'India → Pan-India',
  city: 'Delhi NCR / Meerut Hub',
  whatsappNumber: '919876543210', // Replace with your own WhatsApp Business number (digits only)
  email: 'orders@koragoods.example',
  gstRate: 0.18,
  defaultAdvanceRatio: 0.5,
  defaultUsdInr: 93.55,
  defaultChinaFixedClearanceInr: 18500,
  timezoneLabel: 'IST',
  timezone: 'Asia/Kolkata',
  dataUpdatedLabel: 'TradeStat FY 2025-26 · 31 Dec 2026',
} as const;
