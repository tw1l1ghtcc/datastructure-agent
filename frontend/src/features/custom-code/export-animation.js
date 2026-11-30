/**
 * 自定义代码：把"编译分析后的动画"导出成一个可以离线打开的单文件 HTML。
 *
 * 用途（用户 2026-11-25）：**逐帧对照源码与结构**，看引擎识别出来的结构、每步的落点/指针
 * 跟代码实际做了什么是否一致。所以导出物必须满足：
 *   ① 帧就是**页面里真正画出来的那份 DOM**（不是另写一套渲染器重画，否则对照就没意义）；
 *   ② 源码与帧并排，当前帧对应的高亮源码行必须看得见；
 *   ③ 单个 HTML 文件，双击就能看，不依赖后端/网络（样式也内联进文件）。
 *
 * 格式自定：`<步数据 JSON> + 极小的播放器 + 内联的项目样式`。步数据里每帧只存
 * `{index, line, caption, status, html}` —— `html` 是捕获到的 `.viewport-scene` 内部标记。
 */

/** 导出上限：几千步的自定义代码不可能全存进一个文件，截断并如实报告 */
export const MAX_EXPORT_STEPS = 400;

/** 导出要内联的样式（都在本项目里，导出物不引外链） */
export const EXPORT_CSS_URLS = [
  '/src/features/visualization/visualization.css',
  '/src/features/visualization/window.css',
  '/src/styles/workbench.css',
  '/vendor/plus/app/plus-viz.css',
];

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/** 把 `</script>`、`<` 之类转义掉，避免帧标记里出现脚本结束标签把页面拆开 */
const toScriptJSON = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/**
 * 步数截断。
 *
 * 超长运行时**末尾一定留一帧**（PR #81 评审 §2 的"首末帧"）：这种几十上百步的程序，
 * 最要紧的核对点就是"最后一步到底对不对"。中间省略的步数在这里如实报告，
 * 由调用方写进提示语和导出物本身，绝不静默丢步。
 * @returns {{steps: Array, dropped: number, limit: number, gap: {atIndex:number, skipped:number}|null}}
 */
export function limitExportSteps(steps, max = MAX_EXPORT_STEPS) {
  const list = Array.isArray(steps) ? steps : [];
  const requested = Number(max);
  /* 上限至少留 1 步：宁愿导出一帧，也不要生成一个空动画文件 */
  const limit = Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : MAX_EXPORT_STEPS);
  if (list.length <= limit) return { steps: list.slice(0, limit), limit, dropped: 0, gap: null };
  const dropped = list.length - limit;
  /* limit===1 时只留第一步（否则"首"就没了） */
  const head = limit === 1 ? [list[0]] : list.slice(0, limit - 1);
  const kept = limit === 1 ? head : [...head, list[list.length - 1]];
  return { steps: kept, limit, dropped, gap: limit === 1 ? null : { atIndex: head.length, skipped: dropped } };
}

/**
 * 一帧的说明文字：**优先用页面上「本步解释」里真正显示的那两行**。
 *
 * 为什么不能只用 `step.description`（用户 2026-11-30 一路问到的那个盲点）：图状运行的
 * 「本步解释」挂在 `.viewport-scene` 外面（它不跟着画布缩放），所以抓 `innerHTML` 抓不到它，
 * 导出页的说明就退化成"第 53 行"。真正说明"这一步在图上干了什么"（写了边 0 → 1、
 * 把顶点 1 的 color 改成 1、游标到过哪些顶点）的是那两行文字，这里把它补进帧里。
 * 页面没给（结构分支的说明画在画布内部，本来就被抓进去了）就退回 `step.description`。
 * @returns {{caption: string, status: string}}
 */
export function frameTextOf({ explainCaption = '', explainStatus = '', step = null } = {}) {
  const caption = String(explainCaption ?? '').trim() || String(step?.description ?? '').trim();
  const status = String(explainStatus ?? '').trim() || (step?.done ? '运行结束' : '');
  return { caption, status };
}

/**
 * 逐帧抓取页面真实画面：`draw` 把视图切到这一步，`read` 读回这一帧（说明文字 + DOM）。
 *
 * **无论成功还是失败，`restore` 都会被调用**（PR #81 评审 §2：导出完成或失败后恢复用户原来的
 * 播放位置）。抓帧是"借"视图一格一格重画，只要有一帧渲染抛错，以前的写法就跑不到恢复语句，
 * 用户点一次导出就被丢到别的步骤上，还得自己找回原处。
 * @returns {Array} 帧数组（下标即文件里的帧序号）
 */
export function captureFrames({ steps = [], draw, read, restore } = {}) {
  const frames = [];
  try {
    const list = Array.isArray(steps) ? steps : [];
    for (let index = 0; index < list.length; index += 1) {
      draw(list[index], index);
      frames.push({ index, ...read(list[index], index) });
    }
  } finally {
    if (typeof restore === 'function') restore();
  }
  return frames;
}

/** 导出文件名：`custom-animation-20261125-1930-c-bracket.html`（只留安全字符） */export function exportFileName({ title = '', language = '', at = new Date() } = {}) {
  const stamp = (() => {
    const date = at instanceof Date && !Number.isNaN(at.getTime()) ? at : new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return String(date.getFullYear()) + pad(date.getMonth() + 1) + pad(date.getDate())
      + '-' + pad(date.getHours()) + pad(date.getMinutes());
  })();
  const slug = String(title)
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'code';
  const lang = String(language).toLowerCase() === 'cpp' ? 'cpp' : 'c';
  return `custom-animation-${stamp}-${lang}-${slug}.html`;
}

const codeLinesHTML = (code) => String(code ?? '')
  .replace(/\r\n/g, '\n')
  .split('\n')
  .map((text, index) => `<li data-line="${index + 1}"><span class="xs-ln">${index + 1}</span><span class="xs-lt">${escapeHTML(text) || ' '}</span></li>`)
  .join('');

const metaChips = (meta) => [
  ['语言', meta.language === 'cpp' ? 'C++' : 'C'],
  ['插桩', meta.degradedMode ?? 'full'],
  ['结构', meta.structure ?? '—'],
  ['步数', meta.steps ?? 0],
  /* 只有被截断时才出现：告诉离线读者这个文件里到底有哪几步（PR #81 评审 §2） */
  ['实际保留', meta.range ?? ''],
  ['导出时间', meta.exportedAt ?? ''],
].filter(([, value]) => value !== '' && value !== null && value !== undefined)
  .map(([key, value]) => `<span class="xs-chip"><b>${escapeHTML(key)}</b>${escapeHTML(value)}</span>`)
  .join('');

/**
 * 生成导出用的 HTML（纯函数：给什么就写什么，不做 IO，方便单测）。
 * @param {{title?:string, code?:string, steps:Array<{index:number,line:number,caption?:string,status?:string,html:string}>, css?:string, meta?:object}} input
 */
export function buildAnimationHTML({ title = '自定义代码动画', code = '', steps = [], css = '', meta = {} } = {}) {
  const frames = (Array.isArray(steps) ? steps : []).map((step, index) => ({
    index: Number.isFinite(step?.index) ? step.index : index,
    line: Number(step?.line) || 0,
    caption: String(step?.caption ?? ''),
    status: String(step?.status ?? ''),
    html: String(step?.html ?? ''),
  }));
  const total = frames.length;
  const payload = {
    title: String(title),
    total,
    frames,
    meta: { ...meta, steps: total },
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(title)} · 动画导出</title>
<style>
/* —— 项目自己的样式（导出时可离线播放，所以内联进来） —— */
${css}
</style>
<style>
/* —— 导出页外壳（只用 xs-* 前缀，不碰项目类名） —— */
.xs-body{margin:0;padding:0;min-height:100vh;background:#f5f6fa;color:#202633;font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif}
.xs-head{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-end;padding:18px 22px 10px}
.xs-eyebrow{margin:0 0 4px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#8792a6}
.xs-head h1{margin:0;font-size:20px}
.xs-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}
.xs-chip{display:inline-flex;gap:6px;align-items:baseline;padding:3px 9px;border-radius:20px;background:#fff;border:1px solid #e3e8ee;font-size:11px;color:#5a6678}
.xs-chip b{font-weight:600;color:#8792a6}
.xs-hint{margin:0;font-size:11px;color:#8792a6}
.xs-main{display:grid;grid-template-columns:minmax(280px,34%) minmax(0,1fr);gap:16px;padding:6px 22px 96px;align-items:start}
@media (max-width:980px){.xs-main{grid-template-columns:minmax(0,1fr)}}
.xs-panel{background:#fff;border:1px solid #e3e8ee;border-radius:12px;padding:12px 14px}
.xs-panel h2{margin:0 0 10px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#8792a6}
.xs-code{margin:0;padding:0;list-style:none;max-height:70vh;overflow:auto;font-family:Consolas,monospace;font-size:12px;line-height:1.7}
.xs-code li{display:flex;gap:10px;padding:0 6px;border-radius:5px;white-space:pre}
.xs-code li.is-current{background:#efeaff;box-shadow:inset 3px 0 0 var(--accent,#6650cf);color:#2a1f6b}
.xs-ln{flex:none;width:2.6em;text-align:right;color:#b3bccb;user-select:none}
.xs-lt{flex:1;min-width:0;overflow-wrap:anywhere}
.xs-stage{min-height:280px;display:flex;align-items:flex-start;justify-content:center;overflow:auto}
.xs-caption{margin:10px 2px 0;font-size:13px;color:#3c4a63}
.xs-status{margin:2px 2px 0;font-size:11px;color:#8792a6}
.xs-bar{position:fixed;left:0;right:0;bottom:0;display:flex;align-items:center;gap:10px;padding:10px 22px;background:#fffffff2;border-top:1px solid #e3e8ee;backdrop-filter:blur(6px)}
.xs-bar button{min-width:42px;padding:7px 12px;border:1px solid #e3e8ee;border-radius:8px;background:#fff;font:inherit;font-size:12px;cursor:pointer}
.xs-bar button:hover{color:var(--accent,#6650cf);border-color:var(--accent,#6650cf)}
.xs-bar .xs-count{font-size:12px;color:#5a6678;font-variant-numeric:tabular-nums;min-width:5.5em;text-align:right}
/* 导出页不要出现滚动条滑块（用户 2026-11-29）：内容照样能用滚轮滚，只是不画出条 */
.xs-body{scrollbar-width:none;-ms-overflow-style:none}
.xs-body::-webkit-scrollbar,.xs-stage::-webkit-scrollbar,.xs-code::-webkit-scrollbar,.xs-stage *::-webkit-scrollbar,.xs-code *::-webkit-scrollbar{width:0;height:0;display:none}
@media (prefers-reduced-motion:reduce){.xs-stage *,.xs-code li{transition:none!important;animation:none!important}}
</style>
</head>
<body class="xs-body">
<header class="xs-head">
  <div>
    <p class="xs-eyebrow">自定义代码 · 动画导出</p>
    <h1>${escapeHTML(title)}</h1>
    <div class="xs-chips">${metaChips({ ...meta, steps: total })}</div>
  </div>
  <p class="xs-hint">← → 单步 ｜ 空格播放/暂停 ｜ 每帧的源码行会同时高亮</p>
</header>
<main class="xs-main">
  <section class="xs-panel">
    <h2>源码</h2>
    <ol class="xs-code" id="xs-code">${codeLinesHTML(code)}</ol>
  </section>
  <section class="xs-panel">
    <h2>这一步的结构</h2>
    <div class="xs-stage" id="xs-stage"></div>
    <p class="xs-caption" id="xs-caption"></p>
    <p class="xs-status" id="xs-status"></p>
  </section>
</main>
<footer class="xs-bar">
  <button type="button" data-act="first" title="第一步">⏮</button>
  <button type="button" data-act="prev" title="上一步">◀</button>
  <button type="button" data-act="play" title="播放/暂停">播放</button>
  <button type="button" data-act="next" title="下一步">▶</button>
  <button type="button" data-act="last" title="最后一步">⏭</button>
  <span class="xs-count" id="xs-count">0 / ${total}</span>
</footer>
<script>
window.__XS_ANIMATION__ = ${toScriptJSON(payload)};
(function () {
  var data = window.__XS_ANIMATION__ || { frames: [] };
  var frames = data.frames || [];
  if (!frames.length) { document.getElementById('xs-caption').textContent = '这次导出没有任何步骤。'; return; }
  var stage = document.getElementById('xs-stage');
  var caption = document.getElementById('xs-caption');
  var status = document.getElementById('xs-status');
  var counter = document.getElementById('xs-count');
  var lines = Array.prototype.slice.call(document.querySelectorAll('#xs-code li'));
  var timer = null;
  var cursor = 0;

  function show(index) {
    cursor = Math.max(0, Math.min(frames.length - 1, index));
    var frame = frames[cursor];
    stage.innerHTML = frame.html || '';
    caption.textContent = frame.caption || '';
    status.textContent = frame.status || '';
    counter.textContent = (cursor + 1) + ' / ' + frames.length;
    for (var i = 0; i < lines.length; i += 1) {
      lines[i].classList.toggle('is-current', Number(lines[i].dataset.line) === Number(frame.line));
    }
    if (location.hash !== '#s=' + cursor) history.replaceState(null, '', '#s=' + cursor);
  }
  function play() {
    if (timer) return stop();
    document.querySelector('[data-act="play"]').textContent = '暂停';
    timer = setInterval(function () {
      if (cursor >= frames.length - 1) return stop();
      show(cursor + 1);
    }, 900);
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    document.querySelector('[data-act="play"]').textContent = '播放';
  }
  document.querySelectorAll('.xs-bar [data-act]').forEach(function (button) {
    button.addEventListener('click', function () {
      var act = button.dataset.act;
      if (act === 'play') return play();
      stop();
      if (act === 'first') show(0);
      else if (act === 'prev') show(cursor - 1);
      else if (act === 'next') show(cursor + 1);
      else if (act === 'last') show(frames.length - 1);
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); stop(); show(cursor - 1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); stop(); show(cursor + 1); }
    else if (event.key === ' ') { event.preventDefault(); play(); }
  });
  var start = /^#s=(\\d+)$/.exec(location.hash);
  show(start ? Number(start[1]) : 0);
})();
</script>
</body>
</html>
`;
}

/** 把导出的 HTML 落成文件（下载）。`doc`/`url` 可注入，方便单测。 */
export function downloadHTML(filename, html, { doc = globalThis.document, url = globalThis.URL, blob = globalThis.Blob } = {}) {
  const file = new blob([html], { type: 'text/html;charset=utf-8' });
  const href = url.createObjectURL(file);
  const anchor = doc.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  doc.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  /* 立刻 revoke 有的浏览器会下成空文件，给下载留一点时间（unref：别拖住 Node 测试进程） */
  const timer = setTimeout(() => url.revokeObjectURL(href), 4000);
  if (timer && typeof timer.unref === 'function') timer.unref();
  return { filename, href, size: file.size ?? html.length };
}

/** 抓取要内联的样式（取不到的跳过，并在返回里报告） */
export async function collectExportCss({ fetchImpl = globalThis.fetch, urls = EXPORT_CSS_URLS } = {}) {
  const missing = [];
  const text = await Promise.all(urls.map(async (url) => {
    try {
      const response = await fetchImpl(url);
      if (!response || !response.ok) throw new Error(String(response && response.status));
      return `/* ${url} */\n` + await response.text();
    } catch {
      missing.push(url);
      return '';
    }
  }));
  return { css: text.filter(Boolean).join('\n'), missing };
}
