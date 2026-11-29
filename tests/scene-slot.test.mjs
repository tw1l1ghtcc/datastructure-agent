import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { swapSceneChild } from '../frontend/src/features/visualization/scene-slot.js';

/**
 * 场景换主视图：只换主视图自己那个节点，场景里其它东西（伴生视图 / 别的面板）必须留着。
 *
 * 这条测试是被一次真实事故逼出来的（用户 2026-11-30）：导出的动画里，非图的数据结构
 * （邻接矩阵 + 颜色数组）跑到第 40 帧左右就不见了，往回拖也找不回来 —— 因为"图长大"时
 * 旧实现用 `scene.replaceChildren(新图)` 把排在下面的伴生视图一起摘掉了，摘掉之后再往里画
 * 也上不了屏幕。这里用最小假 DOM 复现那串替换，断言伴生节点一直在场景里。
 */

const makeScene = () => {
  const scene = {
    tagName: 'div',
    parentNode: null,
    childNodes: [],
    get firstChild() { return scene.childNodes[0] ?? null; },
    append(...items) {
      items.forEach((item) => { item.parentNode = scene; scene.childNodes.push(item); });
    },
    insertBefore(item, before) {
      const index = scene.childNodes.indexOf(before);
      item.parentNode = scene;
      if (index < 0) scene.childNodes.push(item);
      else scene.childNodes.splice(index, 0, item);
    },
    removeChild(item) {
      const index = scene.childNodes.indexOf(item);
      if (index >= 0) scene.childNodes.splice(index, 1);
      item.parentNode = null;
      return item;
    },
    replaceChildren(...items) {
      scene.childNodes.forEach((child) => { child.parentNode = null; });
      scene.childNodes = [];
      scene.append(...items);
    },
  };
  return scene;
};

const node = (name) => ({
  name,
  parentNode: null,
  replaceWith(next) {
    const parent = this.parentNode;
    if (!parent) return;
    const index = parent.childNodes.indexOf(this);
    if (index < 0) return;
    parent.childNodes[index] = next;
    next.parentNode = parent;
    this.parentNode = null;
  },
});

const names = (scene) => scene.childNodes.map((child) => child.name);

test('换主视图时，排在后面的伴生视图必须留在场景里（事故现场）', () => {
  const scene = makeScene();
  const companion = node('矩阵+数组');
  scene.append(node('图'), companion);

  swapSceneChild(scene, scene.childNodes[0], node('图v2'));

  assert.deepEqual(names(scene), ['图v2', '矩阵+数组'], '顺序不变：主视图在上，伴生在下');
  assert.equal(companion.parentNode, scene, '伴生视图不能被摘掉，否则后面每步都画不上屏幕');
});

test('图逐步长大：每一步都换主视图，伴生视图全程在场', () => {
  const scene = makeScene();
  const companion = node('伴随');
  let current = node('图0');
  scene.append(current, companion);

  /* ch6-cycle-detect 的真实节奏：第 39/40/41/42 步各多一条边，之后还有一次（3→0） */
  for (let step = 1; step <= 158; step += 1) {
    if ([39, 40, 41, 42, 123].includes(step)) {
      const next = node('图@' + step);
      swapSceneChild(scene, current, next);
      current = next;
    }
    assert.equal(companion.parentNode, scene, `第 ${step} 步伴生视图被摘掉了`);
  }
  assert.deepEqual(names(scene), ['图@123', '伴随']);
});

test('旧主视图已经不在场景里（被别处重建过）→ 插回最前面，伴生视图不动', () => {
  const scene = makeScene();
  const companion = node('伴随');
  scene.append(companion);
  const detached = node('旧图');

  swapSceneChild(scene, detached, node('新图'));

  assert.deepEqual(names(scene), ['新图', '伴随']);
  assert.equal(companion.parentNode, scene);
});

test('没有旧节点 / 没有新节点：不抛异常也不乱挂', () => {
  const scene = makeScene();
  const companion = node('伴随');
  scene.append(companion);

  assert.equal(swapSceneChild(scene, null, node('新图')).name, '新图');
  assert.deepEqual(names(scene), ['新图', '伴随']);

  const before = names(scene);
  assert.equal(swapSceneChild(scene, scene.childNodes[0], null), null);
  assert.deepEqual(names(scene), before, '没有新主视图就什么都不改');

  /* 同一个节点重复挂：不能挂两遍 */
  const same = scene.childNodes[0];
  assert.equal(swapSceneChild(scene, same, same), same);
  assert.deepEqual(names(scene), ['新图', '伴随']);
});

test('窗口代码里换图只能走 swapSceneChild，不许整块清场（回归守卫）', async () => {
  const source = await readFile(new URL('../frontend/src/features/visualization/window.js', import.meta.url), 'utf8');
  assert.ok(source.includes('swapSceneChild(scene, graphPreview'),
    '自定义代码的图重建必须只换自己那个节点');
  assert.ok(!/scene\.replaceChildren\(graphPreview/.test(source),
    'scene.replaceChildren(图) 会把伴生视图一起摘掉 —— 不许再写回来');
  const resets = source.match(/scene\.replaceChildren\(\)/g) ?? [];
  assert.equal(resets.length, 1, '整块清场只允许出现在 bindRun 换运行那一次');
});
