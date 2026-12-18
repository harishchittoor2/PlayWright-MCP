const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function slotDate(header: string, dayFrom: string): Date {
  const from = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dayFrom);
  const slot = /^(?:Su|Mo|Tu|We|Th|Fr|Sa) (\d{1,2})-([A-Z][a-z]{2})$/.exec(header);
  if (!from || !slot) throw new Error(`Invalid slot date "${header}" or Day From "${dayFrom}".`);
  const month = months.indexOf(slot[2]);
  if (month < 0) throw new Error(`Invalid slot month in "${header}".`);
  const start = Date.UTC(Number(from[3]), Number(from[2]) - 1, Number(from[1]));
  const startDate = new Date(start);
  if (startDate.getUTCFullYear() !== Number(from[3]) ||
      startDate.getUTCMonth() !== Number(from[2]) - 1 ||
      startDate.getUTCDate() !== Number(from[1])) {
    throw new Error(`Invalid Day From "${dayFrom}".`);
  }
  let year = Number(from[3]);
  let date = new Date(Date.UTC(year, month, Number(slot[1])));
  if (date.getTime() < start) date = new Date(Date.UTC(++year, month, Number(slot[1])));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== Number(slot[1]) ||
      date.getTime() - start > 6 * 86_400_000) {
    throw new Error(`Slot "${header}" is outside the displayed week starting ${dayFrom}.`);
  }
  return date;
}
