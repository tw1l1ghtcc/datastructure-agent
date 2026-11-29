import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * 课程目录（`#catalog`）里每个「读笔记」都必须是**真链接**，而且指向学习笔记里真实存在的位置。
 *
 * 为什么要有这条测试（用户 2026-11-30）：目录里 71 个知识单元原来只有标题是链接，
 * 右边那个「读笔记」是一枚死的 `<span>` —— 看着像按钮，点下去什么都没发生。
 * 现在它是指向 `#knowledge?unit=…&section=…` 的链接，而 `section` 必须真的对应
 * `frontend/assets/notes/<unit>.html` 里的某个标题 id，否则跳过去只会停在页首（等于没跳）。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const INDEX = ROOT + 'frontend/index.html';
const NOTES = ROOT + 'frontend/assets/notes/';

const decode = (text) => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

/** 目录里所有 <li> 行：{ xhtml, unit, section, title(行里第一个链接的文字) } */
function catalogRows(html) {
  const rows = [];
  for (const match of html.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)) {
    const row = match[0];
    if (!row.includes('读笔记')) continue;
    const title = /<a href="#knowledge\?unit=[^&"]+&amp;section=[^"]+">([^<]+)<\/a>/.exec(row);
    rows.push({ row, title: title ? title[1] : null });
  }
  return rows;
}

const targetOf = (href) => {
  const query = href.slice(href.indexOf('?') + 1);
  const params = new URLSearchParams(decode(query));
  return { unit: params.get('unit'), section: params.get('section') };
};

test('目录里每个「读笔记」都是链接，不是死的 span', async () => {
  const html = await readFile(INDEX, 'utf8');
  const rows = catalogRows(html);
  assert.ok(rows.length >= 71, '目录里的知识单元偏少：' + rows.length);

  const dead = rows.filter(({ row }) => /<span[^>]*>读笔记<\/span>/.test(row));
  assert.deepEqual(dead.map(({ row }) => row.slice(0, 80)), [], '还有「读笔记」是死的 span：\n' + dead.map(({ row }) => row).join('\n'));

  const notLink = rows.filter(({ row }) => !/<a [^>]*href="#knowledge\?[^"]*"[^>]*>读笔记<\/a>/.test(row));
  assert.deepEqual(notLink.map(({ row }) => row.slice(0, 120)), [], '「读笔记」没有链到学习笔记：\n' + notLink.map(({ row }) => row).join('\n'));
});

test('71 个「读笔记」外观统一：同一套类名（默认绿、hover 紫），没有另类写法', async () => {
  const html = await readFile(INDEX, 'utf8');
  const anchors = [...html.matchAll(/<a class="([^"]*)"[^>]*href="#knowledge\?[^"]*"[^>]*>读笔记<\/a>/g)].map((m) => m[1]);
  assert.ok(anchors.length >= 71, '「读笔记」链接偏少：' + anchors.length);
  const odd = [...new Set(anchors.filter((names) => names.trim() !== 'course-state available course-note-jump'))];
  assert.deepEqual(odd, [], '这些「读笔记」用了别的类名（默认色/hover 会跟别处不一致）：' + odd.join(' | '));
  /* 「二分查找」那一行原来挂的是 course-note-link（紫色常驻）；统一之后这个类名不该再出现在目录里 */
  assert.equal((html.match(/course-note-link/g) || []).length, 0, '还有残留的 course-note-link（紫色常驻样式）');
});

test('「读笔记」和它那行的标题指向同一个 unit + section', async () => {
  const html = await readFile(INDEX, 'utf8');
  const problems = [];
  let compared = 0;
  let workbenchRows = 0;
  for (const { row } of catalogRows(html)) {
    const noteHref = /<a [^>]*href="(#knowledge\?[^"]*)"[^>]*>读笔记<\/a>/.exec(row);
    if (!noteHref) continue;                                     // 上一条测试负责报这个
    const titleHref = /<a href="(#knowledge\?[^"]+)">[^<]+<\/a>/.exec(row);
    if (!titleHref) {
      /* 例外：已经能演示的那一行（二分查找），标题进工作台、"读笔记"进笔记 —— 两个目标本来就不同 */
      if (/href="#workbench"/.test(row)) { workbenchRows += 1; continue; }
      problems.push('这行既没有笔记标题链接，也不是工作台直通行：' + row.slice(0, 100));
      continue;
    }
    compared += 1;
    const a = targetOf(titleHref[1]);
    const b = targetOf(noteHref[1]);
    if (a.unit !== b.unit || a.section !== b.section) {
      problems.push('对不上：标题 ' + a.unit + '/' + a.section + ' ≠ 读笔记 ' + b.unit + '/' + b.section);
    }
  }
  assert.ok(compared >= 70, '比对到的单元偏少：' + compared);
  assert.ok(workbenchRows >= 1, '「二分查找」那一行应是"标题进工作台、读笔记进笔记"');
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('卡片底部那行状态文字与工作台捷径已删除（用户 2026-11-30）', async () => {
  const html = await readFile(INDEX, 'utf8');
  assert.ok(!html.includes('course-footer'), '还有 .course-footer 残留（分隔线会留成一条空壳）');
  for (const text of ['笔记已开放', '二分查找已开放', '进入二分查找']) {
    assert.ok(!html.includes(text), '还有「' + text + '」没删掉');
  }
  /* 结构守卫：卡片只该以"知识单元列表"收尾，后面不再挂别的块 */
  const cards = [...html.matchAll(/<article class="course-card[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.ok(cards.length >= 8, '目录卡片偏少：' + cards.length);
  const odd = cards.filter((card) => !card.trimEnd().endsWith('</ul></details></article>'));
  assert.deepEqual(odd.map((card) => card.slice(-80)), [], '卡片结尾还有别的东西：\n' + odd.map((card) => card.slice(-80)).join('\n'));
});

test('展开控件「查看 N 个知识单元」：动画/样式都在，且 N 与真实单元数一致', async () => {
  const html = await readFile(INDEX, 'utf8');
  const css = await readFile(ROOT + 'frontend/src/styles/workbench.css', 'utf8');

  /* ① 每张卡的 summary 都写着真实数量（别把"查看 6 个"写成 8 个） */
  const cards = [...html.matchAll(/<article class="course-card[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.ok(cards.length >= 8, '目录卡片偏少：' + cards.length);
  const problems = [];
  for (const card of cards) {
    const title = /<h2 id="course-heading-\d+">([^<]+)<\/h2>/.exec(card)?.[1] ?? '?';
    const summary = /<summary>查看 (\d+) 个知识单元<\/summary>/.exec(card);
    if (!summary) { problems.push(title + '：没有「查看 N 个知识单元」这个控件'); continue; }
    const items = (card.match(/<li[\s>]/g) || []).length;
    if (Number(summary[1]) !== items) problems.push(title + '：写着 ' + summary[1] + ' 个，实际 ' + items + ' 个');
  }
  assert.deepEqual(problems, [], problems.join('\n'));

  /* ② 点击时的动效与外观（样式契约：三角会转、内容淡入、尊重"减少动态效果"） */
  const must = [
    ['.course-card details[open] summary::before{transform:rotate(90deg)}', '展开时三角要转 90°'],
    ['@keyframes catalog-topics-in{', '展开要有整块入场动画'],
    ['@keyframes catalog-topic-in{', '展开要有逐条入场动画'],
    ['.course-card details::details-content{block-size:0', '高度过渡（渐进增强）'],
    ['.course-card details[open]::details-content{block-size:auto', '展开态高度 auto'],
    ['.course-card summary{display:inline-flex', '控件换成胶囊样式'],
    ['.course-card summary:focus-visible{', '键盘聚焦要有可见焦点'],
  ];
  const missing = must.filter(([needle]) => !css.includes(needle)).map(([, why]) => why);
  assert.deepEqual(missing, [], '样式契约缺失：' + missing.join('、'));
  const reduced = /@media\(prefers-reduced-motion:reduce\)\{[^}]*\.course-card summary[^}]*animation:none!important/.test(css);
  assert.ok(reduced, '「减少动态效果」时要关掉这些动画');
});

test('八张卡按 bag01 的「折叠条」拼接：斜边折痕 + 悬停撑开 + 统一配色', async () => {
  const css = await readFile(ROOT + 'frontend/src/styles/workbench.css', 'utf8');
  const must = [
    ['.catalog-grid{display:flex', '折叠条要用一行 flex 并排'],
    ['clip-path:polygon(0 0,100% 4%,100% 100%,0 96%)', '奇数折的斜边（折痕）'],
    ['clip-path:polygon(0 4%,100% 0,100% 96%,0 100%)', '偶数折的斜边（镜像）'],
    ['margin-right:-1px', '相邻两张要贴在一起（不留缝）'],
    ['.course-card:nth-child(1){z-index:8}', '靠左的折压在上面（层叠顺序）'],
    ['writing-mode:vertical-rl', '折叠态章节名竖排'],
    ['.course-card:hover,.course-card:focus-within,.course-card:has(details[open]){flex:3.6 1 0', '鼠标移上去（或键盘聚焦/展开列表）要撑开'],
    ['background-color:#eee7ff', '撑开时的颜色提示'],
    ['.course-card.featured{background-color:#fbfaff}', '八张卡统一配色（"查找"不再单独上色）'],
    ['@media(hover:none),(max-width:1100px)', '窄屏/触屏要退回普通网格'],
  ];
  const missing = must.filter(([needle]) => !css.includes(needle)).map(([, why]) => why);
  assert.deepEqual(missing, [], '折叠条样式契约缺失：' + missing.join('、'));

  /* 整体摆正：折叠条本身不旋转/不斜切（每张卡自己的 4% 折痕是另一回事） */
  const gridRule = /\.catalog-grid\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(!/rotate|skew/.test(gridRule), '折叠条整体要摆正，不要再旋转或斜切：' + gridRule);
});

test('每个「读笔记」的 section 在对应笔记里真的有这个标题（跳过去能落在那一节）', async () => {
  const html = await readFile(INDEX, 'utf8');
  const cache = new Map();
  const problems = [];
  let checked = 0;
  for (const { row } of catalogRows(html)) {
    const noteHref = /<a [^>]*href="(#knowledge\?[^"]*)"[^>]*>读笔记<\/a>/.exec(row);
    if (!noteHref) continue;
    const { unit, section } = targetOf(noteHref[1]);
    if (!unit || !section) { problems.push('链接缺 unit 或 section：' + noteHref[1]); continue; }
    if (!cache.has(unit)) {
      try { cache.set(unit, await readFile(NOTES + unit + '.html', 'utf8')); }
      catch { cache.set(unit, null); }
    }
    const notes = cache.get(unit);
    if (notes === null) { problems.push('没有这个笔记文件：' + unit + '.html'); continue; }
    checked += 1;
    if (!notes.includes('id="' + section + '"')) problems.push(unit + '：笔记里没有 id="' + section + '"（跳过去会停在页首）');
  }
  assert.ok(checked >= 71, '检查到的单元偏少：' + checked);
  assert.deepEqual(problems, [], '有「读笔记」跳不到对应位置：\n' + problems.join('\n'));
});
