import { BRAND } from '../config/brand';
import type { OrderTierKey, ProductItem, QuoteBagItem } from '../types';

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function getTierForQty(_product: ProductItem, qty: number): OrderTierKey {
  if (qty <= 5) return 'sample';
  if (qty >= 500) return '500';
  if (qty >= 250) return '250';
  if (qty >= 100) return '100';
  return '50';
}

export function getTierInfo(product: ProductItem, tier: OrderTierKey) {
  return product.tiers.find((t) => t.tier === tier) ?? product.tiers[1] ?? product.tiers[0];
}

export interface LineCalculation {
  unitBaseInr: number;
  logoPerUnitInr: number;
  unitTotalInr: number;
  subtotalExGst: number;
  gstAmount: number;
  totalInclGst: number;
  advanceAmount: number;
  balanceAmount: number;
  estUnitCostPhase1: number;
  estProfitExGst: number;
  estMarginPct: number;
}

export function calculateLine(
  product: ProductItem,
  qty: number,
  tier: OrderTierKey,
  customLogo: boolean
): LineCalculation {
  const tierObj = getTierInfo(product, tier);
  const unitBaseInr = tierObj.unitPriceInr;
  const logoPerUnitInr = customLogo ? (tier === 'sample' ? 0 : product.customLogoAddonInr) : 0;
  const unitTotalInr = unitBaseInr + logoPerUnitInr;
  const subtotalExGst = unitTotalInr * qty;
  const gstAmount = subtotalExGst * BRAND.gstRate;
  const totalInclGst = subtotalExGst + gstAmount;
  const advanceAmount = totalInclGst * BRAND.defaultAdvanceRatio;
  const balanceAmount = totalInclGst - advanceAmount;

  const estUnitCostPhase1 =
    product.sourcing.phase1UnitCostInr + (customLogo && tier !== 'sample' ? product.sourcing.phase1BrandingCostInr : 0);
  const estProfitExGst = subtotalExGst - estUnitCostPhase1 * qty;
  const estMarginPct = subtotalExGst > 0 ? Math.round((estProfitExGst / subtotalExGst) * 100) : 0;

  return {
    unitBaseInr,
    logoPerUnitInr,
    unitTotalInr,
    subtotalExGst,
    gstAmount,
    totalInclGst,
    advanceAmount,
    balanceAmount,
    estUnitCostPhase1,
    estProfitExGst,
    estMarginPct,
  };
}

export interface LandedCostComparison {
  phase1PerUnit: number;
  chinaFobInr: number;
  chinaFreightAndFixedPerUnit: number;
  chinaCif: number;
  chinaDutyBcdSws: number;
  chinaLandedPerUnit: number;
  chinaIgstCreditable: number;
  winner: 'phase1' | 'china';
}

export function calculateLandedComparison(
  product: ProductItem,
  qty: number,
  usdInr: number = BRAND.defaultUsdInr,
  fixedClearanceInr: number = BRAND.defaultChinaFixedClearanceInr
): LandedCostComparison {
  const safeQty = Math.max(1, qty);
  const s = product.sourcing;
  const phase1PerUnit = s.phase1UnitCostInr + s.phase1BrandingCostInr;

  const chinaFobInr = s.phase2ChinaFobUsd * usdInr;
  const chinaFreightAndFixedPerUnit = (s.phase2OceanFreightInr + fixedClearanceInr) / safeQty;
  const chinaCif = chinaFobInr + chinaFreightAndFixedPerUnit;
  const bcd = chinaCif * (s.phase2BcdPercent / 100);
  const sws = bcd * (s.phase2SwsOfBcdPercent / 100);
  const chinaDutyBcdSws = bcd + sws;
  const chinaIgstCreditable = (chinaCif + chinaDutyBcdSws) * BRAND.gstRate;
  const chinaLandedPerUnit = chinaCif + chinaDutyBcdSws + s.phase2PackCostInr;

  return {
    phase1PerUnit,
    chinaFobInr,
    chinaFreightAndFixedPerUnit,
    chinaCif,
    chinaDutyBcdSws,
    chinaLandedPerUnit,
    chinaIgstCreditable,
    winner: chinaLandedPerUnit < phase1PerUnit ? 'china' : 'phase1',
  };
}

export function summarizeBag(items: QuoteBagItem[], products: ProductItem[]) {
  let subtotalExGst = 0;
  let gstAmount = 0;
  let totalInclGst = 0;
  let advanceAmount = 0;
  let totalUnits = 0;
  let estProfitExGst = 0;

  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) continue;
    const calc = calculateLine(product, item.qty, item.tier, item.customLogo);
    subtotalExGst += calc.subtotalExGst;
    gstAmount += calc.gstAmount;
    totalInclGst += calc.totalInclGst;
    advanceAmount += calc.advanceAmount;
    totalUnits += item.qty;
    estProfitExGst += calc.estProfitExGst;
  }

  return {
    subtotalExGst,
    gstAmount,
    totalInclGst,
    advanceAmount,
    balanceAmount: totalInclGst - advanceAmount,
    totalUnits,
    estProfitExGst,
  };
}

export function buildWhatsappQuoteText(
  items: QuoteBagItem[],
  products: ProductItem[],
  buyerInfo: { name: string; company: string; city: string; phone: string; notes: string }
): string {
  const lines: string[] = [
    `*${BRAND.name} — Bulk Quote Request*`,
    buyerInfo.company || buyerInfo.name
      ? `Client: ${[buyerInfo.name, buyerInfo.company, buyerInfo.city].filter(Boolean).join(' · ')}`
      : '',
    buyerInfo.phone ? `Phone: +91 ${buyerInfo.phone}` : '',
    '',
  ].filter((l) => l !== '');

  items.forEach((item, idx) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return;
    const color = product.colors.find((c) => c.id === item.colorId)?.name ?? 'Standard';
    const calc = calculateLine(product, item.qty, item.tier, item.customLogo);
    lines.push(
      `${idx + 1}. ${product.code} ${product.shortTitle} (${color})`,
      `   Qty: ${item.qty} | Logo: ${item.customLogo ? 'Custom Print' : 'Blank'} | ${formatInr(calc.unitTotalInr)}/unit = ${formatInr(calc.subtotalExGst)} ex-GST`
    );
  });

  const totals = summarizeBag(items, products);
  lines.push(
    '',
    `Subtotal (ex-GST): ${formatInr(totals.subtotalExGst)}`,
    `GST (18%): ${formatInr(totals.gstAmount)}`,
    `*Total Payable: ${formatInr(totals.totalInclGst)}*`,
    `50% Advance to Start: ${formatInr(totals.advanceAmount)}`,
    buyerInfo.notes.trim() ? `Notes: ${buyerInfo.notes.trim()}` : ''
  );

  return lines.filter(Boolean).join('\n');
}
