import type { Assumptions, Inputs } from './calc';
import { STATES } from './taxdata';

export interface SharedScenarioIdentity {
  letter?: string;
  name?: string;
  note?: string;
  updatedAt?: string;
}

export interface SharePayload {
  v?: number;
  inputs?: Partial<Inputs>;
  assumptions?: Partial<Assumptions>;
  scenario?: SharedScenarioIdentity;
}

/** Encode JSON as UTF-8 before base64 so custom event names can contain any language or emoji. */
export function encodeSharePayload(payload: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Decode both new UTF-8 links and older ASCII-only links. */
export function decodeSharePayload(encoded: string): SharePayload {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid shared plan');
  return parsed as SharePayload;
}

const NUMERIC_INPUTS: Array<keyof Inputs> = [
  'amount', 'spend', 'debt', 'entity4', 'venture', 'rental', 'gift', 'laterSpend',
  'ppliFee', 'ppliFeeRate', 'setupCost', 'annualAdmin', 'dial', 'preMoveGains',
  'sleevePct', 'costBasis', 'assetValue',
];
const STATE_CODES = new Set(STATES.map((state) => state.code));
const INVALID_NUMBER = (field: string) => `“${field}” is not a valid number.`;

/** Validate user-controlled shared data before it reaches the projection engine. */
export function sharedPayloadError(payload: SharePayload): string | null {
  const inputs = payload.inputs;
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) return 'The shared plan has no readable inputs.';
  for (const key of NUMERIC_INPUTS) {
    const value = inputs[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return INVALID_NUMBER(String(key));
  }
  if (inputs.manual !== undefined) {
    if (!inputs.manual || typeof inputs.manual !== 'object' || Array.isArray(inputs.manual)) return 'The shared investment mix is not readable.';
    for (const key of ['a', 'b', 'c'] as const) {
      const value = inputs.manual[key];
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return INVALID_NUMBER(`manual.${key}`);
    }
  }
  if (inputs.adminFeeItems !== undefined) {
    if (!inputs.adminFeeItems || typeof inputs.adminFeeItems !== 'object' || Array.isArray(inputs.adminFeeItems)) return 'The shared itemized annual costs are not readable.';
    for (const [key, value] of Object.entries(inputs.adminFeeItems)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return INVALID_NUMBER(`adminFeeItems.${key}`);
    }
  }
  if (inputs.drawOverrides !== undefined) {
    if (!inputs.drawOverrides || typeof inputs.drawOverrides !== 'object' || Array.isArray(inputs.drawOverrides)) return 'The shared withdrawal schedule is not readable.';
    for (const [year, value] of Object.entries(inputs.drawOverrides)) {
      if (!/^\d+$/.test(year) || Number(year) < 1 || Number(year) > 30 || typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'The shared withdrawal schedule contains an invalid year or amount.';
    }
  }
  if (inputs.drawEvents !== undefined) {
    if (!inputs.drawEvents || typeof inputs.drawEvents !== 'object' || Array.isArray(inputs.drawEvents) || Object.values(inputs.drawEvents).some((label) => typeof label !== 'string')) return 'The shared event labels are not readable.';
  }
  for (const key of ['state', 'target'] as const) {
    const value = inputs[key];
    if (value !== undefined && (typeof value !== 'string' || !STATE_CODES.has(value))) return `The shared ${key === 'state' ? 'current' : 'destination'} state is not recognized.`;
  }
  if (inputs.basis !== undefined && !['', 'gross', 'net'].includes(inputs.basis)) return 'The shared tax basis is not recognized.';
  if (inputs.filing !== undefined && !['', 'single', 'mfj'].includes(inputs.filing)) return 'The shared filing status is not recognized.';
  if (inputs.mode !== undefined && !['balanced', 'income', 'growth', 'manual'].includes(inputs.mode)) return 'The shared investment mode is not recognized.';
  if (inputs.residency !== undefined && !['none', 'stay', 'second', 'move', 'pr'].includes(inputs.residency)) return 'The shared residency choice is not recognized.';
  if (inputs.adminFeeMode !== undefined && !['unset', 'none', 'basic', 'full', 'complex', 'custom'].includes(inputs.adminFeeMode)) return 'The shared annual-cost scenario is not recognized.';
  if (inputs.ppliFeeMode !== undefined && !['unset', 'none', 'rate', 'fixed'].includes(inputs.ppliFeeMode)) return 'The shared insurance-charge scenario is not recognized.';

  if (payload.scenario !== undefined) {
    const scenario = payload.scenario;
    if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) return 'The shared scenario name or note is not readable.';
    for (const key of ['letter', 'name', 'note', 'updatedAt'] as const) {
      if (scenario[key] !== undefined && typeof scenario[key] !== 'string') return 'The shared scenario name or note is not readable.';
    }
    if ((scenario.name?.length ?? 0) > 200 || (scenario.note?.length ?? 0) > 20_000) return 'The shared scenario name or note is too long.';
    if (scenario.updatedAt !== undefined) {
      const timestamp = Date.parse(scenario.updatedAt);
      if (scenario.updatedAt.trim() === '' || Number.isNaN(timestamp)) return 'The shared scenario date is not readable.';
    }
  }

  if (payload.assumptions !== undefined) {
    if (!payload.assumptions || typeof payload.assumptions !== 'object' || Array.isArray(payload.assumptions)) return 'The shared assumptions are not readable.';
    for (const [key, value] of Object.entries(payload.assumptions)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return INVALID_NUMBER(key);
    }
  }
  return null;
}
