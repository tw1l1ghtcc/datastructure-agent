/**
 * shared/algorithms/final/b/decimal.js —— 带权图的**十进制定点**运算
 *
 * 为什么需要它（PR #81 评审 §4）：权重是十进制小数（0.3 / -0.1 / -0.2），
 * 用 double 做「dist[u] + w < dist[v]」会在 0.3 - 0.1 - 0.2 = -2.7e-17 上判成"还能松弛"，
 * 于是一个**零权环**被误判成负权环。Floyd 早就用 BigInt 定点解决了，这里把那套算法抽出来共用：
 *   · decimalParts(weight)   → { units, places }（0.3 → { units: 3n, places: 1 }）
 *   · decimalUnits(weight, places) → 统一到共同小数位的 BigInt 单元
 *   · formatDecimalUnits(units, places) → 显示用字符串（去掉尾随 0）
 *   · decimalToNumber(units, places)    → 对外结果仍给数字（与原 step 契约一致）
 */

/** 把十进制数字字面量拆成「整数单元 + 小数位数」。支持 1e-3 这类科学计数法。 */
export function decimalParts(weight) {
  const text = String(weight).trim();
  const [mantissaRaw, exponentRaw = '0'] = text.split('e');
  const exponent = Number(exponentRaw);
  const negative = mantissaRaw.startsWith('-');
  const mantissa = negative ? mantissaRaw.slice(1) : mantissaRaw;
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole || '0') + fraction;
  const units = BigInt(digits || '0') * (negative ? -1n : 1n);
  return { units, places: fraction.length - exponent };
}

/** 把某个权重换算到 `places` 位小数的整数单元（不足补零，多了说明调用方算错了 places） */
export function decimalUnits(weight, places) {
  const { units, places: own } = decimalParts(weight);
  if (own === places) return units;
  const diff = places - own;
  return diff >= 0 ? units * 10n ** BigInt(diff) : units / 10n ** BigInt(-diff);
}

/** 整数单元 → 显示字符串（去掉尾随 0，`null` 表示 ∞） */
export function formatDecimalUnits(value, places, infinity = '∞') {
  if (value === null || value === undefined) return infinity;
  if (places <= 0) return String(value);
  const negative = value < 0n;
  const digits = String(negative ? -value : value).padStart(places + 1, '0');
  const whole = digits.slice(0, -places);
  const fraction = digits.slice(-places).replace(/0+$/, '');
  return (negative ? '-' : '') + whole + (fraction ? '.' + fraction : '');
}

/** 整数单元 → JS 数字（对外 step 契约要数字；比较仍然用 BigInt 做） */
export function decimalToNumber(value, places) {
  if (value === null || value === undefined) return Infinity;
  if (places <= 0) return Number(value);
  return Number(value) / 10 ** places;
}

/** 一组权重里最长的小数位数（共同分母） */
export function maxDecimalPlaces(weights) {
  return (weights || []).reduce((max, weight) => Math.max(max, decimalParts(weight).places), 0);
}
