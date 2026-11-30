import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  EXPORT_CSS_URLS, MAX_EXPORT_STEPS, buildAnimationHTML, captureFrames, collectExportCss, downloadHTML, exportFileName, frameTextOf, limitExportSteps,
} from '../frontend/src/features/custom-code/export-animation.js';

/**
 * 任务 003 追加 · 自定义代码导出动画
 *
 * 用户要的是"能拿出去核对的导出物"，所以判据不是"文件生成了"，而是：
 *   ① 单文件、自包含（样式内联、无外链），双击就能看；
 *   ② 每一帧就是页面里画出来的那份 DOM（不另写渲染器），源码行号跟着走；
 *   ③ 帧数据里任何字符都不能把导出页拆开（`</script>` 之类）；
 *   ④ 步数有上限且如实报告截断，不静默丢步。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const frame = (overrides = {}) => ({
  index: 0,
  line: 7,
  caption: '第 7 行',
  status: '',
  html: '<div class="bsviz"><div class="bsviz-cell">1</div></div>',
  ...overrides,
});

const payloadOf = (html) => {
  const match = /window\.__XS_ANIMATION__ = ([^;]+);/.exec(html);
  assert.ok(match, '导出页里没有帧数据');
  return JSON.parse(match[1].replace(/\\u003c/g, '<'));
};

test('导出的 HTML 是自包含单文件：有 doctype、样式内联、没有外链', () => {
  const html = buildAnimationHTML({
    title: '第 3 章 3.3.1 括号匹配',
    code: 'int main(void) {\n  int stack[8];\n  return 0;\n}',
    steps: [frame(), frame({ index: 1, line: 9, caption: '第 9 行' })],
    css: '.bsviz{display:flex;gap:4px}',
    meta: { language: 'c', degradedMode: 'full', structure: 'array', style: 7, exportedAt: '2026-11-25 19:40' },
  });
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="zh-CN">/);
  assert.ok(html.includes('.bsviz{display:flex;gap:4px}'), '项目样式必须内联进来');
  assert.doesNotMatch(html, /<link\b/i, '不能引外部样式表');
  assert.doesNotMatch(html, /<script[^>]+src=/i, '不能引外部脚本');
  assert.doesNotMatch(html, /src="https?:/i, '不能引外部资源');
  /* 元信息要能看见，便于核对是哪一次导出 */
  assert.match(html, /第 3 章 3\.3\.1 括号匹配/);
  assert.match(html, /<b>插桩<\/b>full/);
  assert.match(html, /<b>步数<\/b>2/);
});

test('源码逐行带行号，帧数据与传入的一一对应（HTML 原样保留）', () => {
  const steps = [frame(), frame({ index: 1, line: 9 }), frame({ index: 2, line: 9, status: '运行结束' })];
  const html = buildAnimationHTML({ title: 't', code: 'a\nbb\nccc', steps });
  const lines = [...html.matchAll(/<li data-line="(\d+)">/g)].map((match) => Number(match[1]));
  assert.deepEqual(lines, [1, 2, 3], '源码行必须带 data-line，播放器靠它高亮');
  assert.match(html, /<span class="xs-ln">1<\/span><span class="xs-lt">a<\/span>/);

  const payload = payloadOf(html);
  assert.equal(payload.frames.length, 3);
  assert.deepEqual(payload.frames.map((item) => item.line), [7, 9, 9]);
  assert.equal(payload.frames[2].status, '运行结束');
  assert.equal(payload.frames[0].html, steps[0].html, '帧标记不能改写');
  assert.equal(payload.total, 3);
  /* 播放器要有的控件都在（用户 2026-11-26：进度条滑块不要，只留按钮 + 步数） */
  for (const act of ['first', 'prev', 'play', 'next', 'last']) assert.match(html, new RegExp(`data-act="${act}"`));
  assert.doesNotMatch(html, /id="xs-range"/, '导出页不该再有进度条滑块');
  assert.match(html, /is-current/, '播放器里要有"当前源码行"的高亮逻辑');
});

test('注入安全：帧里的脚本/标签字符不能把导出页拆开', () => {
  const evil = '</script><script>alert(1)</script><img src=x onerror=alert(2)>';
  const html = buildAnimationHTML({ title: 't', code: 'x', steps: [frame({ html: evil })] });
  /* 整页只允许有"帧数据 + 播放器"那一个 script 块，注入的那份必须被转义成文本 */
  assert.equal((html.match(/<script/gi) || []).length, 1, '多出来的 script 说明注入没转义干净');
  assert.equal((html.match(/<\/script>/gi) || []).length, 1, '出现第二个 </script> 就说明页面被拆开了');
  const payload = payloadOf(html);
  assert.equal(payload.frames[0].html, evil, '转义只是序列化层面，取回来必须一模一样');
  /* 标题同理 */
  const titled = buildAnimationHTML({ title: '</title><script>x</script>', code: '', steps: [frame()] });
  assert.equal((titled.match(/<script/gi) || []).length, 1);
  assert.doesNotMatch(titled, /<title><\/title><script>/);
});

test('步数上限：超过上限截断并如实报告，且末尾留真正的末步', () => {
  assert.equal(MAX_EXPORT_STEPS, 400);
  const many = Array.from({ length: 523 }, (_, index) => frame({ index }));
  const capped = limitExportSteps(many);
  assert.equal(capped.steps.length, 400);
  assert.equal(capped.dropped, 123);
  /* 首段连续 + 末帧是真正的最后一步（超长运行最要紧的核对点就是"最后对不对"） */
  assert.equal(capped.steps[0].index, 0);
  assert.equal(capped.steps[398].index, 398);
  assert.equal(capped.steps.at(-1).index, 522);
  assert.deepEqual(capped.gap, { atIndex: 399, skipped: 123 });
  const small = limitExportSteps([frame()]);
  assert.equal(small.dropped, 0);
  assert.equal(small.gap, null);
  assert.equal(limitExportSteps(null).steps.length, 0);
  assert.equal(limitExportSteps(many, 0).steps.length, 1, '上限至少留 1 步，不能生成空动画');
});

test('抓帧：中途渲染失败也要把用户原来的播放位置恢复（PR #81 §2）', () => {
  const drawn = [];
  const restored = [];
  const steps = [{ lineId: '3' }, { lineId: '4' }, { lineId: '5' }];
  const read = (step) => ({ line: Number(step.lineId), caption: '第 ' + step.lineId + ' 行', status: '', html: '<i></i>' });

  /* 正常路径：每帧都画一遍，末尾恢复一次，恢复在抓完之后 */
  const frames = captureFrames({
    steps,
    draw: (step, index) => drawn.push(index),
    read,
    restore: () => restored.push('restore'),
  });
  assert.deepEqual(drawn, [0, 1, 2]);
  assert.deepEqual(frames.map((f) => f.line), [3, 4, 5]);
  assert.deepEqual(restored, ['restore']);

  /* 失败路径：第 2 步渲染抛错，恢复仍然必须发生，而且错误照旧抛上去让用户看到 */
  const restoredAfterThrow = [];
  assert.throws(() => captureFrames({
    steps,
    draw: (step, index) => { if (index === 1) throw new Error('渲染炸了'); },
    read,
    restore: () => restoredAfterThrow.push('restore'),
  }), /渲染炸了/);
  assert.deepEqual(restoredAfterThrow, ['restore'], '导出失败后也必须恢复播放位置');

  /* 没有 restore（例如页面上还没有播放器）也不能崩 */
  assert.equal(captureFrames({ steps, draw: () => {}, read }).length, 3);
  assert.deepEqual(captureFrames({ steps: null, draw: () => {}, read }).length, 0);
});

test('文件名：安全字符 + 语言 + 时间戳', () => {
  const name = exportFileName({ title: 'ch3-bracket', language: 'c', at: new Date('2026-11-25T19:40:00') });
  assert.equal(name, 'custom-animation-20261125-1940-c-ch3-bracket.html');
  const cpp = exportFileName({ title: '最小栈/MinStack', language: 'cpp', at: new Date('2026-11-25T09:05:00') });
  assert.match(cpp, /^custom-animation-20261125-0905-cpp-/);
  assert.match(cpp, /\.html$/);
  assert.doesNotMatch(cpp, /[\\/:*?"<>|]/, '文件名不能带非法字符');
  assert.match(exportFileName({ title: '', language: 'c' }), /-c-code\.html$/);
});

test('样式抓取：抓不到的跳过并报告，不让导出整个失败', async () => {
  assert.ok(EXPORT_CSS_URLS.every((url) => url.startsWith('/')), '样式都从本项目自己的路径取');
  /* 自定义代码可能落到四种画法上，四种的样式都得内联，否则导出页是白板 */
  for (const [kind, needle] of [['数组 .bsviz', 'visualization.css'], ['结构 treeviz', 'visualization.css'], ['图预览', 'window.css'], ['卡片', 'plus-viz.css']]) {
    assert.ok(EXPORT_CSS_URLS.some((url) => url.includes(needle)), kind + ' 的样式没有进导出清单');
  }
  assert.ok(EXPORT_CSS_URLS.some((url) => url.includes('workbench.css')), '设计变量（--accent 等）在 workbench.css 里');
  const asked = [];
  const result = await collectExportCss({
    urls: ['/a.css', '/b.css', '/c.css'],
    fetchImpl: async (url) => {
      asked.push(url);
      if (url === '/b.css') return { ok: false, status: 404, text: async () => '' };
      if (url === '/c.css') throw new Error('network');
      return { ok: true, status: 200, text: async () => `body{/*${url}*/}` };
    },
  });
  assert.deepEqual(asked, ['/a.css', '/b.css', '/c.css']);
  assert.match(result.css, /\/a\.css/);
  assert.deepEqual(result.missing, ['/b.css', '/c.css']);
});

test('下载：用 a[download] 触发，文件名与内容都对得上', () => {
  const created = [];
  const appended = [];
  const anchor = {
    style: {}, attributes: {},
    set href(value) { this.attributes.href = value; },
    get href() { return this.attributes.href; },
    set download(value) { this.attributes.download = value; },
    get download() { return this.attributes.download; },
    click() { this.clicked = true; },
    remove() { this.removed = true; },
  };
  const doc = { body: { appendChild: (node) => appended.push(node) }, createElement: (tag) => { created.push(tag); return anchor; } };
  const urls = { created: [], revoked: [], createObjectURL: (file) => { urls.created.push(file); return 'blob:demo'; }, revokeObjectURL: (href) => urls.revoked.push(href) };
  class FakeBlob { constructor(parts, options) { this.parts = parts; this.type = options?.type; this.size = parts.join('').length; } }

  const out = downloadHTML('demo.html', '<html>hi</html>', { doc, url: urls, blob: FakeBlob });
  assert.deepEqual(created, ['a']);
  assert.equal(anchor.attributes.download, 'demo.html');
  assert.equal(anchor.attributes.href, 'blob:demo');
  assert.equal(anchor.clicked, true);
  assert.equal(anchor.removed, true, '下载后要把临时 <a> 撤掉');
  assert.equal(appended.length, 1);
  assert.equal(urls.created[0].parts[0], '<html>hi</html>');
  assert.equal(urls.created[0].type, 'text/html;charset=utf-8');
  assert.equal(out.filename, 'demo.html');
  assert.equal(out.size, '<html>hi</html>'.length);
});

test('接线：页面有导出控件，app.js 用同一套视图抓帧再导出', async () => {
  const html = await readFile(ROOT + 'frontend/index.html', 'utf8');
  assert.match(html, /id="export-animation"/, '缺少导出控件');
  assert.match(html, /<button id="export-animation"[^>]*>导出动画<\/button>/, '控件文案要是"导出动画"');

  const app = await readFile(ROOT + 'frontend/src/app.js', 'utf8');
  assert.match(app, /from '\.\/features\/custom-code\/export-animation\.js'/, 'app.js 要接导出模块');
  assert.match(app, /\$\('export-animation'\)\.hidden = !custom/, '只有自定义代码才显示导出控件');
  assert.match(app, /viz\.setStep\(step, \{ stepIndex: index \}\)/, '抓帧必须用页面自己的视图重画这一步');
  assert.match(app, /querySelector\('\[data-viz-scene\]'\)/, '要抓的是可视化舞台（.viewport-scene）');
  assert.match(app, /scene\.innerHTML/, '帧内容来自真实画出来的 DOM');
  assert.match(app, /collectExportCss\(\)/, '样式要内联，才能离线打开');
  assert.match(app, /downloadHTML\(exportFileName\(/, '落盘时用统一文件名规则');
});

/* ---------------- 导出页里的播放器真能跑（不是"生成了文件"就算完） ---------------- */

function runPlayer({ html, hash = '' }) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const nodes = new Map();
  const makeNode = (id, extra = {}) => {
    const node = {
      id, dataset: {}, textContent: '', innerHTML: '', value: '0', classes: new Set(), listeners: new Map(), style: {},
      setAttribute(name, value) { node[name] = value; },
      addEventListener(type, fn) { node.listeners.set(type, fn); },
      dispatch(type) { node.listeners.get(type)?.({ type, preventDefault() {} }); },
      classList: { toggle(name, on) { if (on) node.classes.add(name); else node.classes.delete(name); }, add(n) { node.classes.add(n); }, contains(n) { return node.classes.has(n); } },
      ...extra,
    };
    return node;
  };
  const codeLines = [1, 2, 3].map((line) => {
    const li = makeNode('li-' + line);
    li.dataset.line = String(line);
    return li;
  });
  const bar = {
    stage: makeNode('xs-stage'), caption: makeNode('xs-caption'), status: makeNode('xs-status'),
    counter: makeNode('xs-count'), range: makeNode('xs-range'),
    play: makeNode('play', { dataset: { act: 'play' } }),
    prev: makeNode('prev', { dataset: { act: 'prev' } }),
    next: makeNode('next', { dataset: { act: 'next' } }),
    first: makeNode('first', { dataset: { act: 'first' } }),
    last: makeNode('last', { dataset: { act: 'last' } }),
  };
  nodes.set('xs-stage', bar.stage);
  nodes.set('xs-caption', bar.caption);
  nodes.set('xs-status', bar.status);
  nodes.set('xs-count', bar.counter);
  nodes.set('xs-range', bar.range);
  const document = {
    getElementById: (id) => nodes.get(id) ?? makeNode(id),
    querySelector: (selector) => (selector === '[data-act="play"]' ? bar.play : makeNode(selector)),
    querySelectorAll: (selector) => {
      if (selector === '#xs-code li') return codeLines;
      if (selector === '.xs-bar [data-act]') return [bar.first, bar.prev, bar.play, bar.next, bar.last];
      return [];
    },
    addEventListener: (type, fn) => { document.listeners.set(type, fn); },
    listeners: new Map(),
    dispatchKey(key) { document.listeners.get('keydown')?.({ key, preventDefault() {} }); },
  };
  const location = { hash };
  const history = { calls: [], replaceState(_state, _title, hashValue) { history.calls.push(hashValue); } };
  const window = { __XS_ANIMATION__: null };
  const timers = [];
  const api = new Function('window', 'document', 'location', 'history', 'setInterval', 'clearInterval', script);
  api(window, document, location, history, (fn) => { timers.push(fn); return timers.length; }, () => {});
  return { bar, codeLines, document, location, history, timers, payload: window.__XS_ANIMATION__ };
}

test('导出页的播放器能真的一步步走：首帧、上下一步、键盘、进度条、#s= 深链', () => {
  const frames = [
    frame({ index: 0, line: 1, caption: '第 1 行', html: '<div id="f0">A</div>' }),
    frame({ index: 1, line: 2, caption: '第 2 行', html: '<div id="f1">B</div>' }),
    frame({ index: 2, line: 3, caption: '第 3 行', status: '运行结束', html: '<div id="f2">C</div>' }),
  ];
  const html = buildAnimationHTML({ title: 't', code: 'a\nbb\nccc', steps: frames, css: '' });

  const player = runPlayer({ html });
  /* 打开就是第 1 帧，并对上源码第 1 行 */
  assert.equal(player.bar.stage.innerHTML, frames[0].html);
  assert.equal(player.bar.counter.textContent, '1 / 3');
  assert.equal(player.codeLines[0].classes.has('is-current'), true);
  assert.equal(player.codeLines[1].classes.has('is-current'), false);
  assert.equal(player.history.calls.at(-1), '#s=0', '当前帧要写进地址栏，方便分享某一帧');

  player.bar.next.dispatch('click');
  assert.equal(player.bar.stage.innerHTML, frames[1].html);
  assert.equal(player.bar.counter.textContent, '2 / 3');
  assert.equal(player.codeLines[1].classes.has('is-current'), true, '源码高亮要跟着换行');

  player.bar.last.dispatch('click');
  assert.equal(player.bar.counter.textContent, '3 / 3');
  assert.equal(player.bar.status.textContent, '运行结束');
  player.bar.next.dispatch('click');
  assert.equal(player.bar.counter.textContent, '3 / 3', '最后一步再点不会越界');

  player.bar.prev.dispatch('click');
  assert.equal(player.bar.counter.textContent, '2 / 3');
  player.bar.first.dispatch('click');
  assert.equal(player.bar.counter.textContent, '1 / 3');

  player.document.dispatchKey('ArrowRight');
  assert.equal(player.bar.counter.textContent, '2 / 3', '方向键单步');
  player.document.dispatchKey('ArrowRight');
  player.document.dispatchKey('ArrowLeft');
  assert.equal(player.bar.counter.textContent, '2 / 3');

  /* 进度条滑块已按用户要求去掉：这里不再验证拖动，只验证按钮/键盘/深链 */
  player.document.dispatchKey('ArrowRight');
  player.document.dispatchKey('ArrowRight');
  assert.equal(player.bar.counter.textContent, '3 / 3', '方向键连点能走到最后一步');
  player.document.dispatchKey('ArrowLeft');
  assert.equal(player.bar.counter.textContent, '2 / 3');

  /* #s= 深链：直接打开第 3 帧 */
  const deep = runPlayer({ html, hash: '#s=2' });
  assert.equal(deep.bar.counter.textContent, '3 / 3');
  assert.equal(deep.bar.stage.innerHTML, frames[2].html);
});

test('导出页没有步骤时给一句人话，不是白屏', () => {
  const html = buildAnimationHTML({ title: 't', code: 'x', steps: [] });
  const player = runPlayer({ html });
  assert.match(player.bar.caption.textContent, /没有任何步骤/);
});


test('导出帧的说明文字：优先用页面上「本步解释」那两行，拿不到才退回 step.description', () => {
  /* 图状运行的说明画在画布外面，抓 innerHTML 抓不到 —— 所以文字要单独补进帧 */
  assert.deepEqual(
    frameTextOf({ explainCaption: '这一步改了顶点 1 的 color → 1', explainStatus: '游标到过：0 → 1', step: { description: '第 17 行' } }),
    { caption: '这一步改了顶点 1 的 color → 1', status: '游标到过：0 → 1' },
  );
  assert.deepEqual(
    frameTextOf({ step: { description: '第 42 行' } }),
    { caption: '第 42 行', status: '' },
    '页面没给说明时要退回步骤自己的描述，不能导出空白',
  );
  assert.deepEqual(
    frameTextOf({ explainCaption: '  ', step: { done: true } }),
    { caption: '', status: '运行结束' },
    '空白说明不算说明；最后一步要写"运行结束"',
  );
});
