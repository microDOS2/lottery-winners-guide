export type AdminItems = { trustee: number; cpa: number; legal: number; entity: number; reporting: number };

export const ADMIN_PRESETS: Record<'basic' | 'full' | 'complex', { label: string; items: AdminItems }> = {
  basic: { label: 'Basic domestic administration', items: { trustee: 8000, cpa: 4000, legal: 0, entity: 1500, reporting: 1500 } },
  full: { label: 'Full domestic trust structure', items: { trustee: 12000, cpa: 6000, legal: 5000, entity: 2000, reporting: 0 } },
  complex: { label: 'Complex or multiple-entity administration', items: { trustee: 20000, cpa: 10000, legal: 10000, entity: 4000, reporting: 6000 } },
};

export const ADMIN_LINES: Array<[keyof AdminItems, string]> = [
  ['trustee', 'Trustee and trust administration'], ['cpa', 'Certified public accountant (CPA) and annual tax preparation'], ['legal', 'Attorney, legal, and compliance'], ['entity', 'LLC and registered-agent costs'], ['reporting', 'Reporting, custody, and other administration'],
];

export const adminTotal = (items: AdminItems) => ADMIN_LINES.reduce((sum, [key]) => sum + Math.max(0, items[key] || 0), 0);
