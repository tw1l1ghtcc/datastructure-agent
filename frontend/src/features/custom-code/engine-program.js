/**
 * engine-program.js -- 整程序模式的接线（从 app.js 抽出来，便于 headless 验证）
 *
 * 流程：用户代码 → `POST /api/detect/trace`（真编译 + 插桩 + 折叠 layers）
 *      → 组装成**与 plus 示例同形**的 run（`plus:true` / `structure:'structure'` / `rawSteps[].layers`）
 *      → 交给 `createPlusView` 渲染，完全不碰 Step v1 schema。
 *
 * 为什么要抽出来：这段是浏览器里最容易断的一环（行号映射、done 标记、字段名），
 * 抽成纯函数 + 注入 request 就能在 node 里逐条断言。
 */

/**
 * 这段代码是不是"整程序"（含 main）？
 *
 * 判定放宽到常见写法：`int main(`、`void main(`、`main (`（K&R 风格）。
 * 只出现在注释里的不算 —— 先去掉注释再判，避免把示例注释当成 entry。
 */
export function isProgramSource(code) {
  const text = String(code ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  return /(^|\n)\s*(?:(?:int|void)\s+)?main\s*\(/.test(text);
}

/** 这段代码看起来是"完整 C/C++ 源码"（带预处理/结构体定义），极简翻译器吃不下 */
export function looksLikeFullSource(code) {
  const text = String(code ?? '');
  return /^\s*#\s*(?:include|define)\b/m.test(text) || /\b(?:typedef|struct|class)\b/.test(text) || isProgramSource(text);
}

/** 这段代码看起来是 C++（只看内容，不看「编译语言」下拉）
 *
 * 与后端 `detect-engine.looksLikeCpp` 用同一套标记：为了在**运行前**就把语言下拉切对，
 * 不必等编译失败再靠后端重试（后端那条路仍在，双保险）。
 */
const CPP_MARKERS = [
  /\bclass\s+[A-Za-z_]\w*/,
  /\bnamespace\b/,
  /\btemplate\s*</,
  /\b(?:public|private|protected)\s*:/,
  /\bnullptr\b/,
  /#include\s*<(?:iostream|string|vector|map|queue|stack|algorithm|set|list)>/,
  /\bstd\s*::/,
  /[A-Za-z_]\w*\s*::\s*[A-Za-z_]\w*/,
  /\bnew\s+[A-Za-z_]\w*/,
  /\bcout\b|\bcin\b|\bcerr\b/,
];

export function looksLikeCpp(code) {
  const text = String(code ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  return CPP_MARKERS.some((re) => re.test(text));
}

/**
 * @param {{request:Function, now?:Function}} deps request(path, {body, signal})
 * @returns {(input:{code:string, language?:string, signal?:AbortSignal}) => Promise<object>}
 */
/**
 * 开头连续"画不出结构"的步要裁掉多少（没有任何 style 3/9/10 层的步）。
 *
 * 导出是为了**后端登记 run 时用同一条规则**：前端把开头 N 步裁掉再播，
 * 后端若整段存，「问一步」按前端给的 stepIndex 就会读到另一步（答错步）。
 * @param {Array} steps layerRun.steps
 * @returns {number} 需要裁掉的步数（0 表示不用裁）
 */
export function drawableHeadCount(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const first = list.findIndex((step) => (step.layers || []).some((layer) => [3, 9, 10].includes(layer.style)));
  return first > 0 ? first : 0;
}

export function createEngineProgramRun({ request, now = () => Date.now() } = {}) {
  if (typeof request !== 'function') throw new Error('createEngineProgramRun 需要 request(path, opts)');

  return async function runEngineProgram({ code, language = 'c', signal, stdin = '' } = {}) {
    const data = await request('/api/detect/trace', {
      body: {
        code, language, maxSteps: 4000, withLayers: true, ...(stdin ? { stdin } : {}),
        /* register:true → 后端顺手把这次运行登记成 run。
           「问一步」拿 runId 去问步骤问答，没有这条登记就只能 404（用户 2026-11-30）。 */
        register: true,
      },
      signal,
    });
    if (!data || data.ok !== true) {
      const detail = data?.error?.message || data?.log || '整程序跟踪失败。';
      throw new Error(String(detail).slice(0, 420));   // 错误里带行号与可用库清单，别截太狠
    }
    const layerRun = data.layerRun;
    if (!layerRun || layerRun.ok !== true) {
      throw new Error(layerRun?.error || '这段代码没能折叠出可画的结构。');
    }
    /* 插桩是分级降级的（full → no-dump → trace-only）。降到 no-dump 时**一条结构事件都没有**，
       画面上就是"一张空图/什么都没有" —— 必须说出来，不能让用户对着空白猜。 */
    const degradedNote = data.degradedMode && data.degradedMode !== 'full'
      ? `插桩已降级（${data.degradedMode}）：这段代码里有插桩暂不支持的写法，所以只能看到执行到哪一行，`
        + '看不到变量和结构。把语句拆成一行一条、或用更朴素的写法，通常就能恢复完整结构。'
      : null;
    /* 程序异常退出（exit(7) / 崩溃 / 超时）不是"运行成功"：轨迹还能看，但必须说明它不完整。 */
    const exitNote = data.abnormalExit
      ? (data.exitNote || `程序异常退出（exit ${data.exitCode}）：轨迹可能不完整。`)
      : null;
    const sourceLines = String(code ?? '').split('\n').map((text, i) => ({ lineId: String(i + 1), text }));

    /* 纯数组的示例走**本项目的数组链路**（`.bsviz-*` + 8 组 keyframes + 指针 FLIP），
       结构族才走 plus 的 svg 卡片。为什么要分：
       数组窗口的"动画"是这套 CSS 带来的，全塞进 svg 卡片就只剩很淡的淡入，看起来像没有动画。
       **只有"每步恰好一个数组层"时才走数组链路**：宿主的数组视图一次只能画一个数组，
       多数组时（评审报告 §3.5）以前只取第一个、后面那个直接消失 —— 那种情况交给 svg 卡片，
       每层一张卡，名称/字符标签/未知标记都保留（这条是复审定的规矩，不改）。 */
    /* 一维数组（style 1/5/6）与"顺序栈 / 成员数组"（style 7 的竖向内存单元，data.cells）都是线性结构：
       第三章、第五章的主菜单里它们本来就画成同一套格子（.bsviz），自定义代码没有理由换一张卡。 */
    const ARRAY_STYLES = new Set([1, 5, 6, 7]);
    const allLayers = layerRun.steps.flatMap((step) => step.layers || []);
    const singleArray = layerRun.steps.every((step) => (step.layers || []).filter((l) => ARRAY_STYLES.has(l.style)).length <= 1);
    const isArrayRun = allLayers.length > 0 && singleArray && allLayers.every((layer) => ARRAY_STYLES.has(layer.style));
    const hasStackLayer = allLayers.some((layer) => layer.style === 7);
    /* style 7 的格子叫 cells（`[{ value, label }]`，cells[0] 是栈底）；style 1/5/6 叫 values。 */
    const cellsOf = (layer) => (Array.isArray(layer && layer.data && layer.data.cells) ? layer.data.cells : null);
    const arrayLayerOf = (layers) => (layers || []).find((item) => Array.isArray(item.data && item.data.values))
      || (layers || []).find((item) => cellsOf(item))
      || null;
    const valuesOf = (layers) => {
      const layer = arrayLayerOf(layers);
      if (!layer) return [];
      const cells = cellsOf(layer);
      if (cells) return cells.map((cell) => (cell && cell.value !== undefined ? cell.value : cell));
      return layer.data.values.slice();
    };
    /* 标签（字符数组的 `h`/`i`、未初始化格的 `?`）与数组名必须一起带给宿主：
       只传数值的话（评审报告 §3.5）浏览器里会把 `h` 画成 104、把 `?` 画成 0。 */
    const labelsOf = (layers) => {
      const layer = arrayLayerOf(layers);
      if (!layer) return [];
      const cells = cellsOf(layer);
      if (cells) return cells.map((cell) => (cell && cell.label !== undefined ? cell.label : ''));
      return Array.isArray(layer.data.labels) ? layer.data.labels.slice() : [];
    };
    /* 引擎每步给的"谁在动"：roles.pointers（数组游标 / 结构指针）与 roles.focus1（本步改的格子）。
       数组链路（.bsviz-*）原本只认二分查找的 L/R/M，这两个字段是**附加**的：
       老调用方不带就完全没有影响（见 vendor/plus/app/host-frame.js 的 normalize）。 */
    const rolesOf = (layers) => {
      const pointers = [];
      const focus = [];
      for (const layer of layers || []) {
        const roles = layer.roles || {};
        for (const p of roles.pointers || []) pointers.push({ id: p.id, label: p.label, index: p.index, node: p.node });
        for (const f of roles.focus1 || []) if (Number.isInteger(f)) focus.push(f);
        /* 顺序栈的"栈顶"就是数组视图里的一个游标：style 7 的层只给了 top 下标，
           不补这一颗药丸，竖向内存单元改成横向格子后就看不到栈顶在哪了。 */
        const top = layer.style === 7 && layer.data ? layer.data.top : null;
        if (Number.isInteger(top) && top >= 0) {
          const label = String(layer.data.topLabel || 'top');
          pointers.push({ id: label, label, index: top, node: null });
        }
      }
      return { pointers, focus: [...new Set(focus)] };
    };

    /* 结构族（树/链表/图）里，程序开头常常有一大段"还没有结点"的步
       —— 申明数组、把 `used[]` 清零、建第一个结点之前的那几步。
       这段在结构视图里只能画成空画布（连结点都没有），看起来像"坏了"。
       所以把**开头连续的空步**裁掉，从第一个真能画出结构的步开始播；
       裁了多少、为什么裁写在说明里，不静默丢步（与 buildLayerRun 里"前面的空白步丢掉"同一条规矩）。 */
    const trimmedHead = drawableHeadCount(layerRun.steps);
    const drawableSteps = trimmedHead ? layerRun.steps.slice(trimmedHead) : layerRun.steps;
    const lastIndex = drawableSteps.length - 1;
    const headTrimNote = trimmedHead
      ? '开头 ' + trimmedHead + ' 步还没有可画的结构（这段在建树/初始化数组），动画从第一个画出结构的步开始。'
      : null;
    /* 轨迹被截断（步骤超过 maxSteps）时，末步**不是**程序的最终结果：
       播放器可以"播到轨迹末尾"，但不能标成 done，也不能把中间状态当 result（评审报告 §3.6）。 */
    const truncated = Boolean(data.truncated);
    const steps = drawableSteps.map((step, index) => {
      const line = step.lineId || '1';
      const values = valuesOf(step.layers);
      const prevValues = index > 0 ? valuesOf(drawableSteps[index - 1].layers) : values;
      /* 本步变了的格子：引擎没给 focus1 时（顺序栈 style 7 就是这种情况）用它兜底，
         否则"写入的格子"不会高亮，画面看起来像没在动。 */
      const changedIndex = values.findIndex((v, i) => v !== prevValues[i]);
      const changed = changedIndex >= 0;
      const roles = rolesOf(step.layers);
      const layer = arrayLayerOf(step.layers);
      const isLast = index === lastIndex;
      /* 变量面板只显示**可证实**的东西：本步行号、当前聚焦格、游标。
         以前 `writes: 0` 是写死的，明明有写入也显示 0（评审报告 §3.9）。 */
      const focusIndex = roles.focus.length ? roles.focus[0] : (isArrayRun ? changedIndex : null);
      return {
        schemaVersion: '1.0',
        algorithm: 'custom-engine',
        stepIndex: index,
        event: changed ? 'write' : 'step',
        sourceVersion: data.degradedMode || 'engine',
        lineId: line,
        /* 数组族：把值放进 step.array，本项目的 createVisualization 才能画格子；
           结构族留空、用 layers 走 svg 卡片 */
        array: isArrayRun ? values : [],
        arrayName: layer ? String(layer.title || layer.id || '').replace(/^arr:/, '') : null,
        labels: isArrayRun ? labelsOf(step.layers) : [],
        target: null,
        /* 没实现的统计就写 null，不冒充 0 */
        variables: {
          line: Number(line) || 1,
          index: focusIndex,
          writes: isLast && !truncated ? 0 : null,
          pointers: roles.pointers.map((p) => (p.index != null ? p.id + '=' + p.index : p.id)),
        },
        /* 数组链路用的附加字段（不参与 Step v1 语义）：本步的游标 + 被改的格子 */
        pointers: isArrayRun ? roles.pointers : [],
        focus: isArrayRun ? roles.focus : [],
        /* 效仿主菜单的"比较变色 / 交换动效"：标记由 engine-layers 的 annotateCompareSwap 产出，
           这里平铺成 step 级字段（渲染端 prototype-array.js 直接用） */
        compares: isArrayRun ? (layer?.roles?.compares || []).map((item) => ({ index: item.index, group: item.group })) : [],
        swap: isArrayRun ? ((layer?.roles?.swaps || [])[0] || null) : null,
        /* 跨结构搬移：这一步"从哪一格搬到哪一格"（engine-layers 按源码配对算出）。
           之前没往 step 上传，渲染端只能看到 layer.roles.flows；两处都给，画箭头时手边有数据。 */
        flows: step.flows || [],
        /* 这一步在执行哪个函数、第几层调用（来自引擎的 E/X 事件）。
           结构视图的图例要显示"调用深度 N（函数名）"，这里漏带就等于白算。 */
        call: step.call ?? null,
        description: '第 ' + line + ' 行',
        note: '第 ' + line + ' 行',
        done: isLast && !truncated && !data.abnormalExit,
        /* 截断 / 异常退出时不能把这一步的数组当成"程序的最终结果"。
           顺序栈（style 7）的"最后一格"只是弹出后留下的旧值，不是结果，所以不冒充 result。 */
        result: isLast && isArrayRun && !hasStackLayer && !truncated && !data.abnormalExit ? values : null,
        layers: step.layers,
      };
    });
    const truncatedNote = truncated
      ? `轨迹被截断（只采到前 ${layerRun.steps.length} 步）：末步是最后观测到的状态，不是程序的最终结果。`
      : null;
    /* §4 的三条"限制要写在界面上"：没有结构 / 有采样上限 / 用了 stdin 但页面没有输入框 */
    const noStructureNote = allLayers.length === 0
      ? '这段代码没有可展示的数据结构（只有标量与行轨迹）——空白不是故障。'
      : null;
    const sampledNote = allLayers.some((l) => (l.data && Array.isArray(l.data.values) && l.data.values.length >= 16)
      || (l.data && Array.isArray(l.data.cells) && l.data.cells.length >= 16))
      ? '数组按最多 16 格采样显示（更长的数组只画前 16 格），不是完整输入。'
      : null;
    const stdinNote = /\b(?:scanf|fscanf|gets|getchar|cin)\s*[\(>]/.test(String(code || '')) && !stdin
      ? '这段代码要读标准输入，但当前页面没有 stdin 输入框：请把数据直接写在代码里（或从接口带 stdin 参数）。'
      : null;
    return {
      /* 说明优先级：异常退出 > 截断 > 没有结构 > 插桩降级 > 采样上限 > stdin > 后端其它说明 */
      notice: exitNote || truncatedNote || noStructureNote || degradedNote || headTrimNote || sampledNote || stdinNote || data.note || null,
      noticeIsInfo: Boolean(data.autoSwitched || noStructureNote || sampledNote || headTrimNote || stdinNote) && !degradedNote && !exitNote && !truncated,
      abnormalExit: Boolean(data.abnormalExit),
      truncated,
      exitCode: data.exitCode ?? null,
      langUsed: data.langUsed || language,
      /* 后端登记过就用它的 runId（步骤问答按这个 id 查），拿不到才退回本地 id */
      runId: data.runId || ('engine-' + now().toString(36)),
      algorithm: 'custom-engine',
      plus: true,
      plusId: 'engine/program',
      uid: 'engine/program',
      variantId: 'engine',
      title: '自定义代码',
      /* 纯数组 → 走本项目数组链路（有自己的 CSS 动画与指针 FLIP）；其余走 plus 的 svg 卡片 */
      structure: isArrayRun ? 'array' : 'structure',
      style: layerRun.style,
      sourceVersion: '插桩 · ' + (data.degradedMode || 'full'),
      sourceLines,
      steps,
      rawSteps: steps,
      families: layerRun.families || [],
    };
  };
}
