const indianGrouping = new Intl.NumberFormat('en-IN');

export function normalizeWalletAmount(value, { allowZero = false } = {}) {
  const input = value.trim();
  const [whole] = input.split('.', 1);
  // Check comma placement before removing it. Indian grouping starts with
  // three digits on the right, then groups the earlier digits in pairs.
  if (whole.includes(',') && !/^[1-9]\d?(?:,\d{2})*,\d{3}$/.test(whole)) {
    throw new Error('Use Indian comma grouping, for example 40,02,020.9090.');
  }

  // MySQL DECIMAL(19, 4) leaves 15 digits before the decimal point.
  // Keep the fractional text as entered, including any trailing zeros.
  const digits = whole.replaceAll(',', '') + input.slice(whole.length);
  if (!/^\d{1,15}(?:\.\d{1,4})?$/.test(digits)) {
    throw new Error('Enter an unsigned amount with up to 15 whole digits and up to 4 decimal places.');
  }

  // JSON numbers cannot have extra leading zeros.
  const amount = digits.replace(/^0+(?=\d)/, '');
  if (!allowZero && /^0(?:\.0+)?$/.test(amount)) {
    throw new Error('Enter an amount greater than zero.');
  }
  return amount;
}

// Convert the exact decimal digits to integer ten-thousandths before adding money.
export function amountUnits(value) {
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const amount = BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
  return negative ? -amount : amount;
}

export function formatWalletMoney(amount) {
  const negative = amount < 0n;
  const magnitude = negative ? -amount : amount;
  const whole = indianGrouping.format(magnitude / 10000n);
  // Show two decimal places and keep any meaningful third or fourth digit.
  const fraction = String(magnitude % 10000n).padStart(4, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${negative ? '−' : ''}₹${whole}.${fraction}`;
}
