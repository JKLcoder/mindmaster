'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const format = read('format-markdown.js');
const renderer = read('renderer.js').replace(/\ninit\(\);\s*$/, '');
const source = '---\nmindmaster: 1\nlinks:\n  首页 / 入口: Maps/专题.md\n---\n- 首页\n  - 入口';
const map = '---\nmindmaster: 1\n---\n- 专题\n  - 子节点';
const home = '/vault/首页.md';
const topic = '/vault/Maps/专题.md';

// 运行真实的指针事件、文件切换、保存和 Markdown 预览逻辑，只替代桌面 IPC 和绘图。
function setup(content = map, overrides = {}) {
  const writes = [];
  const messages = [];
  const api = {
    readMarkdown: async target => ({ ok: true, filePath: '/vault/' + target, content, mtime: 42 }),
    vaultRead: async file => {
      assert.equal(file, topic);
      return { ok: true, content, mtimeMs: 42 };
    },
    vaultWrite: async (file, text) => {
      writes.push({ file, text });
      return { ok: true, mtimeMs: 7 };
    },
    vaultSetLastFile: async () => {},
    ...overrides
  };
  const element = () => ({
    dataset: {}, querySelector() { return null; }, addEventListener() {}, getContext() { return {}; }, focus() {}, setPointerCapture() {},
    classList: { contains: () => true, add() {}, remove() {}, toggle() {} }
  });
  const context = vm.createContext({
    document: { getElementById: element, createElement: element, querySelector: () => null, addEventListener() {} },
    mindApi: api, messages, source, home, clearTimeout
  });
  const run = code => vm.runInContext(code, context);
  run('window = globalThis');
  run(format);
  run(renderer);
  run(`
    render = layout = fitToView = renderFileTree = showWelcome = setSyncState = () => {};
    showToast = msg => messages.push(msg);
    doc = MindFormat.parse(source);
    selectedId = 'n2';
    vault.path = '/vault';
    vault.currentFile = currentPath = home;
    vault.lastSavedContent = currentFileContent();
    const open = openNodeLink;
    let pending;
    openNodeLink = options => { pending = open(options); return pending; };
  `);
  function click(id = 'n2', badge = false) {
    context.event = {
      button: 0, preventDefault() {}, stopPropagation() {},
      target: { closest: selector => selector === (badge ? '[data-action="node-link"]' : '.mind-node') ? { dataset: { id } } : null }
    };
    run('handlePointerDown(event); handlePointerUp(event)');
  }
  function doubleClick(id) {
    click(id);
    click(id);
    return run('pending');
  }
  return { run, writes, messages, doubleClick, badge: () => { click('n2', true); return run('pending'); } };
}

test('只识别文件头的顶层版本标记，兼容 BOM、CRLF 和引号', () => {
  const { run } = setup();
  const isMap = run('MindFormat.isMindMap');
  assert.ok(isMap(run('MindFormat.serialize(doc)')));
  assert.ok(isMap('\uFEFF---\r\ntitle: 示例\r\nmindmaster: "1" # 版本\r\n---\r\n- 根'));
  for (const text of ['- 列表', '正文\n---\nmindmaster: 1\n---', '---\nmindmaster: 1',
    '---\nnotes:\n  mindmaster: 1\n---', '---\nmindmaster: 10\n---', '---\n# mindmaster: 1\n---']) {
    assert.equal(isMap(text), false, text);
  }
});

test('双击节点先保存旧图，再切换文件、选中根节点并展开目录', async () => {
  const { run, writes, doubleClick } = setup();
  run('doc.nodes.root.text = "已修改"; history.push("old")');
  await doubleClick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].file, home);
  assert.match(writes[0].text, /已修改/);
  assert.equal(run('vault.currentFile'), topic);
  assert.equal(run('currentPath'), topic);
  assert.equal(run('vault.fileMtime'), 42);
  assert.ok(run('vault.expanded.has("/vault/Maps")'));
  assert.equal(run('doc.nodes[selectedId].text'), '专题');
  assert.equal(run('history.length'), 0);
  assert.equal(run('mdState'), null);
});

test('点击链条也打开导图，未修改的原图无需写盘', async () => {
  const { run, badge, writes } = setup();
  await badge();
  assert.equal(run('currentPath'), topic);
  assert.equal(writes.length, 0);
});

test('普通 Markdown 即使含有列表，双击仍预览，链条仍编辑', async () => {
  const note = '---\ntitle: 清单\n---\n- 项目';
  for (const action of ['doubleClick', 'badge']) {
    const app = setup(note);
    await app[action]();
    assert.equal(app.run('mdState.mode'), action === 'badge' ? 'edit' : 'preview');
    assert.equal(app.run('mdEditorEl.value'), note);
    assert.equal(app.run('vault.currentFile'), home);
    assert.equal(app.writes.length, 0);
  }
});

test('自链接不重载、不清除撤销记录', async () => {
  const { run, doubleClick } = setup();
  run('doc.nodes.n2.link = "首页.md"; history.push("old")');
  await doubleClick();
  assert.equal(run('history.length'), 1);
  assert.equal(run('currentPath'), home);
});

test('保存失败、取消覆盖、目标无效或被替换均留在原图', async () => {
  for (const app of [
    setup(map, { vaultWrite: async () => ({ ok: false, error: '只读' }) }),
    setup(map, { vaultStat: async () => ({ ok: true, mtimeMs: 3 }) }),
    setup('---\nmindmaster: 1\n---\n没有根节点'),
    setup(map, { vaultRead: async () => ({ ok: true, content: '- 普通列表' }) }),
    setup(map, { vaultRead: async () => ({ ok: false, error: '文件不在仓库内' }) })
  ]) {
    app.run('doc.nodes.root.text = "已修改"; if (mindApi.vaultStat) vault.fileMtime = 1; askConfirm = async () => false');
    await app.doubleClick();
    assert.equal(app.run('vault.currentFile'), home);
    assert.equal(app.run('doc.nodes.root.text'), '已修改');
    assert.match(app.messages.at(-1), /失败/);
  }
});

test('外部网址仍由系统打开', async () => {
  let opened;
  const { run, doubleClick } = setup(null, {
    readMarkdown: async () => ({ ok: false }),
    openLink: async url => { opened = url; return { ok: true }; }
  });
  run('doc.nodes.n2.link = "https://example.org/"');
  await doubleClick();
  assert.equal(opened, 'https://example.org/');
});

test('写盘期间继续编辑时，保留新的修改并暂停本次跳转', async () => {
  const app = setup(map, {
    vaultWrite: async () => {
      app.run('doc.nodes.root.text = "后续编辑"');
      return { ok: true, mtimeMs: 9 };
    }
  });
  app.run('doc.nodes.root.text = "首次编辑"');
  await app.doubleClick();
  assert.equal(app.run('currentPath'), home);
  assert.equal(app.run('doc.nodes.root.text'), '后续编辑');
  assert.ok(app.run('vault.localDirty'));
});

test('从未绑定仓库文件的导图取消跳转，不覆盖编辑内容', async () => {
  const app = setup();
  app.run('vault.currentFile = null; history.push("old"); askConfirm = async () => false');
  await app.doubleClick();
  assert.equal(app.run('doc.title'), '首页');
  assert.equal(app.run('history.length'), 1);
  assert.equal(app.writes.length, 0);
});
