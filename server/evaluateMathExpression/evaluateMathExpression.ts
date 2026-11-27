export function evaluateMathExpression(expression: string): {
  expression: string;
  value: number;
} {
  const cleaned = expression.replace(/\s+/g, '');
  if (!cleaned || cleaned.length > 200 || !/^[0-9+\-*/%^().]+$/.test(cleaned)) {
    throw new Error('Expression contains unsupported characters or is empty.');
  }

  let index = 0;

  const parseExpression = (): number => {
    let left = parseTerm();
    while (index < cleaned.length && (cleaned[index] === '+' || cleaned[index] === '-')) {
      const op = cleaned[index++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (
      index < cleaned.length &&
      (cleaned[index] === '*' || cleaned[index] === '/' || cleaned[index] === '%')
    ) {
      const op = cleaned[index++];
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) {
        throw new Error('Division by zero is not allowed.');
      }
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (index < cleaned.length && cleaned[index] === '^') {
      index++;
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (cleaned[index] === '+') {
      index++;
      return parseUnary();
    }
    if (cleaned[index] === '-') {
      index++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (cleaned[index] === '(') {
      index++;
      const inner = parseExpression();
      if (cleaned[index] !== ')') {
        throw new Error('Mismatched parentheses in expression.');
      }
      index++;
      return inner;
    }

    const start = index;
    while (index < cleaned.length && /[0-9.]/.test(cleaned[index])) {
      index++;
    }
    const token = cleaned.slice(start, index);
    if (!token || Number.isNaN(Number(token))) {
      throw new Error(`Invalid numeric token near position ${start}.`);
    }
    return Number(token);
  };

  const value = parseExpression();
  if (index !== cleaned.length || !Number.isFinite(value)) {
    throw new Error('Malformed mathematical expression.');
  }

  return { expression, value: Number(value.toPrecision(12)) };
}
