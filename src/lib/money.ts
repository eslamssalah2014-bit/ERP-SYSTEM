/**
 * Exact Minor-Unit Money Math (integer piasters/halalas, 2 decimal places).
 * Prevents IEEE-754 floating-point drift (e.g. 20962.4997 -> 20962.50).
 */

export function toMinorUnits(value: number | string | null | undefined): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON * Math.sign(num)) * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

export function roundMoney(value: number | string | null | undefined): number {
  return fromMinorUnits(toMinorUnits(value));
}

export function addMoney(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromMinorUnits(toMinorUnits(a) + toMinorUnits(b));
}

export function subMoney(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

export function sumMoney(values: Array<number | string | null | undefined>): number {
  let acc = 0;
  for (const v of values) {
    acc += toMinorUnits(v);
  }
  return fromMinorUnits(acc);
}

export function mulMoney(qty: number | string | null | undefined, unitPrice: number | string | null | undefined): number {
  const q = Number(qty) || 0;
  const p = toMinorUnits(unitPrice);
  return fromMinorUnits(Math.round(q * p));
}

export function pctMoney(base: number | string | null | undefined, ratePercent: number | string | null | undefined): number {
  const m = toMinorUnits(base);
  const r = Number(ratePercent) || 0;
  return fromMinorUnits(Math.round((m * r) / 100));
}

export function calcLineAmounts(params: {
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  taxRate?: number;
}) {
  const grossMinor = Math.round((Number(params.quantity) || 0) * toMinorUnits(params.unitPrice));
  const discMinor = params.discountAmount
    ? toMinorUnits(params.discountAmount)
    : params.discountPercent
      ? Math.round((grossMinor * (Number(params.discountPercent) || 0)) / 100)
      : 0;
  const netMinor = Math.max(0, grossMinor - discMinor);
  const taxMinor = Math.round((netMinor * (Number(params.taxRate) || 0)) / 100);
  const totalMinor = netMinor + taxMinor;
  return {
    netAmount: fromMinorUnits(netMinor),
    discountAmount: fromMinorUnits(discMinor),
    taxAmount: fromMinorUnits(taxMinor),
    total: fromMinorUnits(totalMinor),
  };
}
