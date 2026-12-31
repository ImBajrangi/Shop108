export type ProductCategory = 'fitness' | 'recovery' | 'optical' | 'packaging';

export type OrderTierKey = 'sample' | '50' | '100' | '250' | '500';

export interface ProductColorway {
  id: string;
  name: string;
  hex: string;
}

export interface ProductTierPricing {
  tier: OrderTierKey;
  label: string;
  minQty: number;
  unitPriceInr: number;
}

export interface ProductFigure {
  code: string;
  label: string;
  caption: string;
  specBar: string;
  aspect: 'portrait' | 'wide' | 'square';
  layoutClass: string;
  image: string;
  detailTone: 'neutral' | 'warm' | 'cool' | 'dark';
}

export interface SourcingComparison {
  phase1SourceLabel: string;
  phase1UnitCostInr: number;
  phase1BrandingCostInr: number;
  phase1LeadDays: string;
  phase2ChinaFobUsd: number;
  phase2OceanFreightInr: number;
  phase2BcdPercent: number;
  phase2SwsOfBcdPercent: number;
  phase2PackCostInr: number;
  phase2LeadDays: string;
}

export interface ProductItem {
  id: string;
  code: string; // e.g. "N°001"
  indexLabel: string; // e.g. "001 / 008"
  slug: string;
  title: string;
  shortTitle: string;
  category: ProductCategory;
  categoryLabel: string;
  hsCode: string;
  importVolumeUsdM: number;
  importGrowthPct: number;
  complianceStatus: 'NO BIS · SAFE' | 'PHASE 2 · CHECK QCO';
  isLowFriction: boolean;
  isFlagship?: boolean;
  moqLabel: string;
  dispatchLabel: string;
  dimensionBar: string;
  unitWeightKg: number;
  customLogoAddonInr: number;
  customLogoOptions: string[];
  targetBuyers: string[];
  suggestedMrpInr: number;
  summary: string;
  paragraphs: string[];
  qualityEdge: string[];
  image: string;
  colors: ProductColorway[];
  tiers: ProductTierPricing[];
  sourcing: SourcingComparison;
  figures: ProductFigure[];
}

export interface QuoteBagItem {
  lineId: string;
  productId: string;
  tier: OrderTierKey;
  qty: number;
  colorId: string;
  customLogo: boolean;
  logoNote: string;
}

export type LeadStatus = 'New' | 'Sent' | 'Sample' | 'Advance' | 'Closed';

export interface BuyerLead {
  id: string;
  name: string;
  segment: 'Gym / Pilates' | 'Physio Clinic' | 'Corporate HR' | 'Fitness Coach' | 'Gifting Agency';
  city: string;
  phone: string;
  estQty: number;
  status: LeadStatus;
  createdAt: string;
}

export type AppView = 'index' | 'list' | 'product';

export type DrawerMode = 'none' | 'quote' | 'about';

export type AboutTab = 'studio' | 'margin' | 'outreach';
