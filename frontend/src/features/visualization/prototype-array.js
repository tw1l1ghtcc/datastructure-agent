// Adapted from prototype01/web/js/arrayView.js (render1D).
// Draw the original SVG axes, ticks and value bars from a workbench snapshot.
import { arraySearch } from '../workbench/array-search.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// 排序清单的唯一来源：workbench/sort-algorithms.js
import { SORT_ALGORITHMS } from '../workbench/sort-algorithms.js';

function svgElement(name, attributes, text) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

const MARKERS = [
  { key: 'left', label: 'L', y: 14 },
  { key: 'right', label: 'R', y: 14 },
  { key: 'mid', label: 'M', y: 34 },
];

/* 自由指针（自定义代码的 i / j / top…）落在空行上：L/R/M 没用掉的档位，从下往上挑，
   同一格有多个指针就上下叠一层（与 vendor/plus/app/host-frame.js 的做法一致）。 */
const FREE_MARKER_ROWS = [54, 34, 14];

function markerIndex(variables, key) {
  if (!variables || (key !== 'mid' && variables.left > variables.right)) return null;
  return variables[key];
}

function markerX(variables, key, center) {
  const index = markerIndex(variables, key);
  if (!Number.isInteger(index)) return null;
  const overlap = key !== 'mid' && variables.left === variables.right;
  return center(index) + (overlap ? (key === 'left' ? -9 : 9) : 0);
}

// 根据算法和变量判断当前格子是否正在被操作/比较
function isComparing(algorithm, variables, index, event) {
  if (!variables) return false;
  const v = variables;
  switch (algorithm) {
    case 'bubble-sort': return v.index !== null && (index === v.index || index === v.index + 1);
    case 'selection-sort': return v.i === index || v.j === index || v.minIndex === index;
    case 'insertion-sort': return v.i === index || v.j === index || (v.j !== null && v.j + 1 === index);
    case 'binary-insertion-sort': return v.mid === index || v.left === index || v.right === index;
    case 'quick-sort': return v.i === index || v.j === index || v.low === index || v.high === index;
    case 'heap-sort': return v.i === index || v.largest === index;
    case 'shell-sort': return v.j === index || (v.j !== null && v.j - v.gap === index);
    // 002 示例库新案例：鸡尾酒排序一次比较相邻两格（index 较小格）
    case 'cocktail-sort': return v.index !== null && (index === v.index || index === v.index + 1);
    // 002 示例库新案例：胜者树比较的是两个叶子下标，选中时高亮胜者
    case 'tournament-sort': return index === v.left || index === v.right || index === v.pick;
    case 'merge-sort':
      // temp uses local offsets; only original-array positions belong on this chart.
      if (index < v.low || index > v.high) return false;
      if (event === 'pick') return v.readIndex === index;
      if (event === 'copy') return Number.isInteger(v.p) && v.p > 0 && v.low + v.p - 1 === index;
      return event === 'compare' && (v.i === index || v.j === index);
    default: return false;
  }
}

// 根据算法和变量判断当前格子是否已经排好序/在有序区内
function isSorted(algorithm, variables, index) {
  if (!variables) return false;
  const v = variables;
  switch (algorithm) {
    case 'bubble-sort': return v.sortedFrom !== undefined && index >= v.sortedFrom;
    case 'selection-sort': return v.i !== null && index < v.i;
    case 'insertion-sort': return v.i !== null && index < v.i;
    case 'heap-sort': return v.heapSize !== null && index >= v.heapSize;
    // 002：两端夹逼——左右已归位的段都算有序
    case 'cocktail-sort': return index < v.settledLeft || index >= v.size - v.settledRight;
    // 002：胜者树每轮确定一个位置，下标小于 settled 的都已有序
    case 'tournament-sort': return Number.isInteger(v.settled) && index < v.settled;
    default: return false;
  }
}

export function buildPrototypeArrayFrame(step, { previous, enter, reduced }) {
  // Let the shared renderer handle both the no-run state and the empty array.
  if (!step?.array.length) return null;

  const { array, variables, event, result } = step;
  const { left, right } = variables;
  const search = arraySearch(step.algorithm);
  const ranges = step.algorithm === 'block-search' ? variables.ranges : [];
  const sorting = SORT_ALGORITHMS.includes(step.algorithm);
  const sortingFinished = sorting && (step.done || event === 'sorted');
  const sortingActive = sorting && event !== 'init' && !sortingFinished;
  const custom = step.algorithm === 'custom-array';
  const adjacent = previous && Math.abs(previous.stepIndex - step.stepIndex) === 1;
  const swapIndex = !enter && adjacent
    ? (step.stepIndex > previous.stepIndex && event === 'swap' ? variables.index
      : step.stepIndex < previous.stepIndex && previous.event === 'swap' ? previous.variables.index : null)
    : null;
  const count = array.length;
  const spacing = Math.max(26, Math.min(56, Math.floor(640 / count)));
  const padLeft = 34;
  const width = padLeft + spacing * count + 18;
  const height = 202;
  const top = 64;
  const bottom = 158;
  const min = Math.min(0, ...array);
  const max = Math.max(0, ...array);
  const yFor = value => bottom - ((value - min) / (max - min || 1)) * (bottom - top);
  const zero = yFor(0);
  const center = index => padLeft + (index + 0.5) * spacing;

  const chart = svgElement('svg', {
    class: 'prototype-array', width, height, viewBox: `0 0 ${width} ${height}`,
    role: 'img', 'aria-label': '按数值绘制的数组柱形图',
  });
  const xEnd = width - 10;
  chart.append(
    svgElement('path', {
      class: 'prototype-array-axis',
      d: `M ${padLeft} ${zero} H ${xEnd} m -4 -4 l 4 4 -4 4 M ${padLeft} ${bottom} V ${top - 6} m -4 4 l 4 -4 4 4`,
    }),
    svgElement('text', { x: xEnd - 4, y: zero - 9 }, 'X'),
    svgElement('text', { x: padLeft - 10, y: top - 2 }, 'Y'),
  );

  const barWidth = spacing * 0.6;
  /* 效仿主菜单：自定义代码里"谁在被比较 / 谁刚被交换"由引擎标出来（engine-layers 的
     annotateCompareSwap），这里只负责表现：比较→变色（多组比较标序号），交换→动效标识。 */
  const compareMarks = Array.isArray(step.compares) ? step.compares : [];
  const compareGroups = new Set(compareMarks.map((item) => item.group ?? 1));
  const showCompareIndex = compareGroups.size > 1;
  const swapPair = Array.isArray(step.swap) ? step.swap : null;

  array.forEach((value, index) => {
    const x = center(index);
    const y = yFor(value);
    // 修复：sorting 为 true 时，!sorting 为 false，不会错误地把 left/right 当作排除区间
    const excluded = !sorting && !custom && (index < left || index > right);
    const cell = svgElement('g', { class: 'prototype-array-cell', 'data-index': index });
    if (excluded) cell.classList.add('is-excluded');
    const found = event === 'found' && index === result;
    if (search && !found && index === variables.index) cell.classList.add('is-comparing');
    if ((!sorting || sortingActive) && index === variables.mid) cell.classList.add('is-mid');
    if (found) cell.classList.add('is-found');
    if (custom && event === 'write' && index === variables.index) cell.classList.add('is-comparing');
    /* 本步在比较的格子：变色；同一行有多组比较时给每格标上是第几组 */
    const mark = compareMarks.find((item) => item.index === index);
    if (mark) {
      cell.classList.add('is-comparing');
      if (showCompareIndex) {
        const badge = svgElement('g', { class: 'prototype-compare-badge' });
        badge.append(
          svgElement('circle', { cx: x + spacing / 2 - 6, cy: top - 26, r: 7 }),
          svgElement('text', { x: x + spacing / 2 - 6, y: top - 23, 'text-anchor': 'middle' }, String(mark.group ?? 1)),
        );
        cell.append(badge);
      }
    }
    if (swapPair && (index === swapPair[0] || index === swapPair[1])) cell.classList.add('is-swapping');
    
    // 修复：使用具体的映射逻辑来高亮排序状态
    if (sorting) {
      if (sortingFinished || (sortingActive && isSorted(step.algorithm, variables, index))) cell.classList.add('is-sorted');
      if (sortingActive && isComparing(step.algorithm, variables, index, event)) cell.classList.add('is-comparing');
    }

    const label = String(value);
    const valueLabel = svgElement('text', { class: 'prototype-array-value', x, y: value < 0 ? y + 13 : y - 6 }, label);
    if (label.length > Math.floor((spacing - 4) / 6)) {
      valueLabel.setAttribute('textLength', String(spacing - 4));
      valueLabel.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    const valueMark = svgElement('g', {});
    valueMark.append(
      svgElement('rect', {
        x: x - barWidth / 2, y: value === 0 ? zero - 2 : Math.min(y, zero),
        width: barWidth, height: Math.max(2, Math.abs(zero - y)), rx: 2,
      }),
      valueLabel,
    );
    cell.append(
      valueMark,
      svgElement('path', { class: 'prototype-array-axis', d: `M ${x} ${zero} v 4` }),
      svgElement('text', { x, y: 187 }, index),
    );
    chart.append(cell);

    const wasExcluded = !sorting && !custom && previous && (index < previous.variables.left || index > previous.variables.right);
    if (enter || (previous && excluded !== wasExcluded) || found ||
        (custom && event === 'write' && index === variables.index)) {
      if (!reduced) cell.animate([{ opacity: enter || !excluded ? 0.2 : 1 }, { opacity: excluded ? 0.4 : 1 }], {
        duration: 260, easing: 'ease-out', delay: enter ? (index % 8) * 35 : 0,
      });
    }
    if (!reduced && swapIndex !== null && (index === swapIndex || index === swapIndex + 1)) {
      const offset = index === swapIndex ? spacing : -spacing;
      valueMark.animate([{ transform: `translateX(${offset}px)` }, { transform: 'translateX(0)' }], {
        duration: 320, easing: 'ease-out',
      });
    }
    /* 交换动效（自定义代码）：两格的值互相"飞过去"，再配合上方那对 ⇄ 箭头 */
    if (!reduced && swapPair && (index === swapPair[0] || index === swapPair[1])) {
      const other = index === swapPair[0] ? swapPair[1] : swapPair[0];
      const offset = center(other) - center(index);
      valueMark.animate([
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${offset}px)`, opacity: 0.35, offset: 0.5 },
        { transform: 'translateX(0)', opacity: 1 },
      ], { duration: 420, easing: 'cubic-bezier(.22,.68,.32,1)' });
    }
  });

  /* 交换标识：在两格之间画一对反向箭头（只在真的发生交换的那一帧出现） */
  if (swapPair && swapPair.length === 2) {
    const xa = center(swapPair[0]);
    const xb = center(swapPair[1]);
    const yMid = top - 34;
    const arrow = svgElement('g', { class: 'prototype-swap-badge', 'data-swap': swapPair.join('-') });
    arrow.append(
      svgElement('path', { d: `M ${xa} ${yMid} H ${xb}`, fill: 'none' }),
      svgElement('path', { d: `M ${xb} ${yMid + 7} H ${xa}`, fill: 'none' }),
      svgElement('text', { x: (xa + xb) / 2, y: yMid - 6, 'text-anchor': 'middle' }, '⇄'),
    );
    chart.append(arrow);
  }

  for (const range of ranges) {
    if (range.size === 0) continue;
    const x = center(range.start) - spacing / 2;
    const right = center(range.end) + spacing / 2;
    const active = range.blockIndex === variables.blockIndex;
    const label = '块 ' + range.blockIndex + ' · 最大 ' + range.max;
    chart.append(
      svgElement('path', { d: 'M ' + (x + 2) + ' 48 v -5 H ' + (right - 2) + ' v 5',
        fill: 'none', stroke: active ? '#6650cf' : '#8796ab', 'stroke-width': active ? 2 : 1 }),
      svgElement('text', { x: (x + right) / 2, y: 36, 'text-anchor': 'middle',
        textLength: Math.min(range.size * spacing - 3, label.length * 7),
        lengthAdjust: 'spacingAndGlyphs', 'data-array-block': range.blockIndex,
        'data-active': active }, label)
    );
  }

  for (const { key, label, y } of MARKERS) {
    if (sorting && !sortingActive) continue;
    const x = markerX(variables, key, center);
    if (x === null) continue;
    const marker = svgElement('g', { class: `prototype-marker is-${key}`, 'data-ptr': key });
    marker.append(
      svgElement('rect', { x: x - 8, y: y - 9, width: 16, height: 16, rx: 4 }),
      svgElement('text', { x, y: y + 2 }, label),
    );
    chart.append(marker);
    const from = enter ? null : markerX(previous?.variables, key, center);
    if (!reduced && from !== x) {
      const start = from === null ? { opacity: 0 } : { transform: `translateX(${from - x}px)` };
      marker.animate([start, { opacity: 1, transform: 'translateX(0)' }], { duration: 260, easing: 'ease-out' });
    }
  }

  /* 自由指针：名字不是 L/R/M 的游标（自定义代码的 top / i / j / cur…）。
     宿主的三行语义只认 L/R/M，所以这些指针以前在数组视图上**根本不显示** ——
     顺序栈换成横向格子后连"栈顶在哪"都看不出来。这里用同一套 .prototype-marker 胶囊画在空行，
     位置变化同样补 260ms 补间；只认 step.pointers（Step v1 之外的附加字段），
     主菜单的排序/查找不带这个字段，行为一个字节都不变。 */
  const freePointers = Array.isArray(step.pointers) ? step.pointers : [];
  if (freePointers.length) {
    const usedRows = new Set(MARKERS
      .filter(({ key }) => Number.isInteger(markerIndex(variables, key)))
      .map(({ y }) => y));
    const freeRows = FREE_MARKER_ROWS.filter(y => !usedRows.has(y));
    const stacked = new Map();
    for (const pointer of freePointers) {
      const name = String(pointer?.id ?? pointer?.label ?? 'ptr');
      if (MARKERS.some(({ key }) => key === name)) continue;      // 已在三行语义里画过
      const index = Number(pointer?.index);
      if (!Number.isInteger(index) || index < 0 || index >= array.length) continue;
      const raw = String(pointer.label ?? name);
      /* 屏上只放短名（"top（栈顶）" → "top"），全名留给变量面板 */
      const text = raw.replace(/（[^）]*）/g, '').trim() || raw;
      const row = stacked.get(index) || 0;
      stacked.set(index, row + 1);
      const y = freeRows[Math.min(row, freeRows.length - 1)];
      const x = center(index);
      const width = Math.max(16, 8 + text.length * 7);
      const marker = svgElement('g', { class: 'prototype-marker is-free', 'data-ptr': name });
      marker.append(
        svgElement('rect', { x: x - width / 2, y: y - 9, width, height: 16, rx: 4 }),
        svgElement('text', { x, y: y + 2, 'text-anchor': 'middle' }, text),
      );
      chart.append(marker);
      const before = (Array.isArray(previous?.pointers) ? previous.pointers : [])
        .find(item => String(item?.id) === name);
      const fromIndex = Number(before?.index);
      const from = enter || !Number.isInteger(fromIndex) ? null : center(fromIndex);
      if (!reduced && from !== x) {
        const start = from === null ? { opacity: 0 } : { transform: `translateX(${from - x}px)` };
        marker.animate([start, { opacity: 1, transform: 'translateX(0)' }], { duration: 260, easing: 'ease-out' });
      }
    }
  }

  return { cells: [chart], pointers: new Map() };
}
