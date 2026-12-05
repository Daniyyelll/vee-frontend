import { describe, expect, it } from "vitest";
import { decimalToMinor, minorToDecimal } from "./money";

// Amounts marked "fixture" are real values from wordpress/fixtures/.
const minorToDecimalCases: [string, number, string, string][] = [
  ["17000", 2, "170.00", "fixture: product price"],
  ["8000", 2, "80.00", "fixture: Greater Cairo flat rate"],
  ["25000", 2, "250.00", "fixture: Giza cart total"],
  ["42000", 2, "420.00", "fixture: order receipt total"],
  ["0", 2, "0.00", "zero"],
  ["5", 2, "0.05", "fewer digits than the minor unit"],
  ["50", 2, "0.50", "keeps the trailing zero"],
  ["100", 2, "1.00", "exactly one major unit"],
  ["170", 0, "170", "currency without minor units"],
  ["0", 0, "0", "zero without minor units"],
  ["1234", 3, "1.234", "three-decimal currency"],
  ["170000000", 6, "170.000000", "fixture: raw_prices precision 6"],
  [
    "900719925474099312",
    2,
    "9007199254740993.12",
    "beyond Number.MAX_SAFE_INTEGER",
  ],
  ["-500", 2, "-5.00", "negative fee"],
  ["-5", 2, "-0.05", "small negative fee"],
  ["00017000", 2, "170.00", "leading zeros"],
];

describe("minorToDecimal", () => {
  it.each(minorToDecimalCases)(
    "converts %s with minor unit %i to %s (%s)",
    (minor, minorUnit, decimal) => {
      expect(minorToDecimal(minor, minorUnit)).toBe(decimal);
    },
  );

  it.each([
    ["170.00", "already a decimal: double conversion"],
    ["", "empty"],
    [" 17000", "whitespace"],
    ["17,000", "grouping separator"],
    ["1e5", "exponent notation"],
    ["+5", "explicit plus sign"],
    ["--5", "double sign"],
    ["-", "sign only"],
    ["abc", "not a number"],
  ])("rejects %j (%s)", (minor) => {
    expect(() => minorToDecimal(minor, 2)).toThrow(RangeError);
  });

  it.each([-1, 1.5, Number.NaN])("rejects minor unit %s", (minorUnit) => {
    expect(() => minorToDecimal("17000", minorUnit)).toThrow(RangeError);
  });

  it("names the rejected value in the error", () => {
    expect(() => minorToDecimal("170.00", 2)).toThrow('"170.00"');
  });
});

const decimalToMinorCases: [string, number, string, string][] = [
  ["170.00", 2, "17000", "product price"],
  ["80.00", 2, "8000", "flat rate"],
  ["170", 2, "17000", "no decimal part"],
  ["170.5", 2, "17050", "short decimal part"],
  ["0.05", 2, "5", "drops leading zeros"],
  ["0.00", 2, "0", "zero"],
  ["0", 2, "0", "bare zero"],
  ["170", 0, "170", "currency without minor units"],
  ["1.234", 3, "1234", "three-decimal currency"],
  [
    "9007199254740993.12",
    2,
    "900719925474099312",
    "beyond Number.MAX_SAFE_INTEGER",
  ],
  ["-5.00", 2, "-500", "negative fee"],
  ["-0.05", 2, "-5", "small negative fee"],
  ["-0.00", 2, "0", "no negative zero"],
];

describe("decimalToMinor", () => {
  it.each(decimalToMinorCases)(
    "converts %s with minor unit %i to %s (%s)",
    (decimal, minorUnit, minor) => {
      expect(decimalToMinor(decimal, minorUnit)).toBe(minor);
    },
  );

  it.each([
    ["170.005", 2, "more precision than the currency: never round"],
    ["170.5", 0, "fraction in a currency without minor units"],
    ["", 2, "empty"],
    [".5", 2, "missing integer part"],
    ["170.", 2, "missing fraction digits"],
    ["1e2", 2, "exponent notation"],
    ["17,000.00", 2, "grouping separator"],
    [" 170", 2, "whitespace"],
    ["abc", 2, "not a number"],
  ])("rejects %j with minor unit %i (%s)", (decimal, minorUnit) => {
    expect(() => decimalToMinor(decimal, minorUnit)).toThrow(RangeError);
  });

  it.each([-1, 1.5, Number.NaN])("rejects minor unit %s", (minorUnit) => {
    expect(() => decimalToMinor("170.00", minorUnit)).toThrow(RangeError);
  });
});

it.each(["17000", "8000", "25000", "42000", "0", "5", "-500"])(
  "round-trips the Store API amount %s",
  (minor) => {
    expect(decimalToMinor(minorToDecimal(minor, 2), 2)).toBe(minor);
  },
);
