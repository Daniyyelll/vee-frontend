// Store API money is an integer string in the currency's minor units
// ("17000" with currency_minor_unit 2 is 170.00). Vee's types use decimal
// strings ("170.00"). This module is the only place that converts between
// them, using string operations only: floats cannot hold every amount exactly.

const MINOR_AMOUNT = /^-?\d+$/;
const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/;

function assertMinorUnit(minorUnit: number): void {
  if (!Number.isInteger(minorUnit) || minorUnit < 0) {
    throw new RangeError(`Invalid currency minor unit: ${minorUnit}`);
  }
}

function stripLeadingZeros(digits: string): string {
  return digits.replace(/^0+(?=\d)/, "");
}

// Zero is never negative: "-0.00" and "-0" both lose their sign.
function signFor(negative: boolean, digits: string): string {
  return negative && /[1-9]/.test(digits) ? "-" : "";
}

/** `minorToDecimal("17000", 2)` → `"170.00"`. Throws RangeError if invalid. */
export function minorToDecimal(minor: string, minorUnit: number): string {
  assertMinorUnit(minorUnit);
  if (!MINOR_AMOUNT.test(minor)) {
    throw new RangeError(`Not a minor-unit amount: ${JSON.stringify(minor)}`);
  }
  const negative = minor.startsWith("-");
  const digits = stripLeadingZeros(negative ? minor.slice(1) : minor);
  const sign = signFor(negative, digits);
  if (minorUnit === 0) return sign + digits;

  const padded = digits.padStart(minorUnit + 1, "0");
  const integer = padded.slice(0, -minorUnit);
  const fraction = padded.slice(-minorUnit);
  return `${sign}${integer}.${fraction}`;
}

/** `decimalToMinor("170.00", 2)` → `"17000"`. Never rounds; throws instead. */
export function decimalToMinor(decimal: string, minorUnit: number): string {
  assertMinorUnit(minorUnit);
  const match = DECIMAL_AMOUNT.exec(decimal);
  if (!match) {
    throw new RangeError(`Not a decimal amount: ${JSON.stringify(decimal)}`);
  }
  const [, minus, integer, fraction = ""] = match;
  if (fraction.length > minorUnit) {
    throw new RangeError(
      `${JSON.stringify(decimal)} has more than ${minorUnit} decimal places`,
    );
  }
  const digits = stripLeadingZeros(integer + fraction.padEnd(minorUnit, "0"));
  return signFor(minus === "-", digits) + digits;
}
