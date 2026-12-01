// Australian Business Number checks (ATO checksum). A live ABN Lookup needs an ABR GUID; until then the checksum catches typos.

const WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

export const abnDigits = (s: string) => s.replace(/\s+/g, "");

/** True for an 11-digit number that passes the ATO checksum. */
export function isValidAbn(input: string) {
  const s = abnDigits(input);
  if (!/^\d{11}$/.test(s)) return false;
  const sum = [...s].reduce((acc, ch, i) => acc + (Number(ch) - (i === 0 ? 1 : 0)) * WEIGHTS[i], 0);
  return sum % 89 === 0;
}

/** "51824753556" -> "51 824 753 556" */
export function fmtAbn(input: string) {
  const s = abnDigits(input);
  return /^\d{11}$/.test(s) ? `${s.slice(0, 2)} ${s.slice(2, 5)} ${s.slice(5, 8)} ${s.slice(8)}` : input;
}
