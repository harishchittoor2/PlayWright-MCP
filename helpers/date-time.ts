export function parseDate(value: string, context?: string): Date {
  const prefix = context ? `${context}: ` : '';
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new Error(`${prefix}Invalid date "${value}"; expected dd/MM/yyyy.`);
  const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  if (date.getUTCFullYear() !== Number(match[3]) ||
      date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[1])) {
    throw new Error(`${prefix}Invalid calendar date "${value}".`);
  }
  return date;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
