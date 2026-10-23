export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Convierte valores monetarios de Excel a número.
 * Devuelve error cuando el texto no es interpretable: nunca asume cero.
 */
export function parseMoney(value: unknown): { value: number | null; error: string | null } {
  if (value === null || value === undefined) return { value: null, error: null };

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { value: null, error: 'Valor monetario inválido.' };
    return { value: round2(value), error: null };
  }

  const original = String(value).trim();
  if (!original) return { value: null, error: null };
  if (original.startsWith('#')) return { value: null, error: `Error de Excel (${original}).` };

  let cleaned = original
    .replace(/\$/g, '')
    .replace(/\u00a0/g, '')
    .replace(/\s/g, '')
    .replace(/COP/gi, '');

  const negative = /^\(.*\)$/.test(cleaned);
  if (negative) cleaned = cleaned.slice(1, -1);

  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: null, error: `Valor monetario no reconocido ("${original}").` };
  }

  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric)) {
    return { value: null, error: `Valor monetario no reconocido ("${original}").` };
  }

  return { value: round2(negative ? -numeric : numeric), error: null };
}
