'use strict';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FONT = '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';
const SAVE_KEY = 'mind-master:autosave:v1';

const PALETTE = {
  white:  { fill: '#ffffff', stroke: '#d8dfe8', link: '#c8d1dc' },
  yellow: { fill: '#fff3a8', stroke: '#e7d97f', link: '#dbc765' },
  blue:   { fill: '#dff4ff', stroke: '#9bd2ec', link: '#8cc9e6' },
  green:  { fill: '#e2f7e9', stroke: '#a8d9b8', link: '#98cda8' },
  pink:   { fill: '#ffe5ef', stroke: '#efb9cd', link: '#e6a7bf' }
};

const NODE_WIDTH = 160;
const NODE_MIN_HEIGHT = 42;
const TEXT_MAX_WIDTH = NODE_WIDTH - 32;
const LINE_HEIGHT = 20;
const PAD_X = 16;
const PAD_Y = 10;
const V_GAP = 12;
const H_GAP = 66;

const svg = document.getElementById('map');
const viewportEl = document.getElementById('viewport');
const linksLayer = document.getElementById('links-layer');
const nodesLayer = document.getElementById('nodes-layer');
const stage = document.getElementById('stage');
const editorLayer = document.getElementById('editor-layer');
const toolbar = document.getElementById('toolbar');
const sidebar = document.getElementById('sidebar');
const helpPanel = document.getElementById('help-panel');
const toastEl = document.getElementById('toast');
const statusStats = document.getElementById('status-stats');
const statusMode = document.getElementById('status-mode');
const syncStateEl = document.getElementById('sync-state');
const searchInput = document.getElementById('searchInput');
const layoutModeSelect = document.getElementById('layoutModeSelect');
const linkStyleSelect = document.getElementById('linkStyleSelect');
const fileInput = document.getElementById('file-input');
const vaultPathEl = document.getElementById('vaultPath');
const vaultMenuEl = document.getElementById('vault-menu');
const fileTreeEl = document.getElementById('fileTree');
const fileSearchInput = document.getElementById('fileSearchInput');
const welcomeEl = document.getElementById('welcome');
const nodePanelEl = document.getElementById('node-panel');
const nodePanelTitle = document.getElementById('node-panel-title');
const nodeLinkInput = document.getElementById('nodeLinkInput');
const nodeNoteInput = document.getElementById('nodeNoteInput');
const contextMenuEl = document.getElementById('node-context-menu');
const treeContextMenuEl = document.getElementById('tree-context-menu');
const nodeTooltipEl = document.getElementById('node-tooltip');
const nodeTooltipTextEl = document.getElementById('node-tooltip-text');
const mdViewerEl = document.getElementById('md-viewer');
const mdTitleEl = document.getElementById('mdTitle');
const mdSaveStateEl = document.getElementById('mdSaveState');
const mdEditorEl = document.getElementById('mdEditor');
const mdPreviewEl = document.getElementById('mdPreview');
const modalBackdropEl = document.getElementById('modal-backdrop');
const modalBoxEl = modalBackdropEl.querySelector('.modal-box');
const modalTitleEl = document.getElementById('modal-title');
const modalMessageEl = document.getElementById('modal-message');
const modalInputEl = document.getElementById('modal-input');
const modalSelectEl = document.getElementById('modal-select');
const modalOkBtn = document.getElementById('modal-ok');
const modalCancelBtn = document.getElementById('modal-cancel');

const measureCanvas = document.createElement('canvas');
const measureCtx = measureCanvas.getContext('2d');

let doc = null;
let currentPath = null;
let selectedId = null;
let viewport = { x: 0, y: 0, scale: 1 };
let autoArrange = true;
let searchQuery = '';
let spacePressed = false;
let drag = null;
let editingId = null;
let editBefore = null;
let finishEdit = null;
let history = [];
let future = [];
let idCounter = 0;
let autosaveTimer = null;
let toastTimer = null;
let fileSaveTimer = null;
let mdState = null;
let mdSaveTimer = null;
let lastPointerNodeId = null;
let lastPointerNodeTime = 0;
let pinnedTooltipNodeId = null;
let tooltipHideTimer = null;
let vault = {
  path: null,
  tree: [],
  currentFile: null,
  loaded: false,
  fileMtime: null,
  autoSavePaused: false,
  fileQuery: '',
  expanded: new Set(),
  hiddenDirs: [],
  imageDir: '',
  syncState: 'synced',
  externalChanged: new Set(),
  localDirty: false,
  lastSavedContent: null
};

function createNode(id, text, parentId, color = 'white') {
  return {
    id,
    text,
    parentId,
    children: [],
    color,
    collapsed: false,
    link: '',
    note: '',
    x: 0,
    y: 0,
    side: 'right'
  };
}

function ensureSettings() {
  if (!doc.settings) doc.settings = {};
  if (!doc.settings.layoutMode) doc.settings.layoutMode = 'bidirectional';
  if (!doc.settings.linkStyle) doc.settings.linkStyle = 'curved';
  return doc.settings;
}

function createDemoDoc() {
  const nodes = {};
  const add = (id, text, parentId, color = 'white') => {
    nodes[id] = createNode(id, text, parentId, color);
    if (parentId && nodes[parentId]) nodes[parentId].children.push(id);
  };

  add('root', '小红书运营', null, 'blue');

  add('content', '内容优化（点击可预览）', 'root', 'yellow');
  add('content-title', '标题5公式', 'content');
  add('content-cover', '封面5要素', 'content', 'yellow');
  add('content-body', '正文结构与关键词', 'content');
  add('content-time', '发布时间与频次', 'content');
  add('content-words', '评论区高频词', 'content');

  add('data', '数据复盘与复盘', 'root');
  add('data-board', '数据看板与记录表', 'data');
  add('data-test', '单变量测试循环', 'data');
  add('data-library', '方法库与30篇测试法', 'data');
  add('data-project', '冷启动期项目管理', 'data', 'yellow');

  add('interaction', '互动与评论运营', 'root');
  add('interaction-guide', '引导互动设计', 'interaction');
  add('interaction-insight', '评论区与用户洞察', 'interaction');
  add('interaction-negative', '负面评论应对', 'interaction');

  add('traffic', '流量获取（冷启动）', 'root');
  add('traffic-seo', 'SEO关键词布局', 'traffic');
  add('traffic-rank', '搜索排名监测', 'traffic');
  add('traffic-hot', '选题与热点借势', 'traffic');
  add('traffic-vertical', '垂类小号矩阵', 'traffic');
  add('traffic-poi', '同城与 POI 流量', 'traffic');

  add('topics', '选题库与竞品分析', 'root');
  add('topics-sop', '选题库SOP', 'topics', 'yellow');
  add('topics-compare', '竞品拆解5维度', 'topics');
  add('topics-six', '六大选题方向', 'topics', 'yellow');
  add('topics-reuse', '爆款二次利用', 'topics');

  add('growth', '涨粉与复利转化', 'root');
  add('growth-profile', '主页四件套', 'growth');
  add('growth-persona', '人设与差异化', 'growth');
  add('growth-hook', '关注转化钩子', 'growth');
  add('growth-private', '私域引流合规', 'growth');
  add('growth-analysis', '复盘分析', 'growth');

  nodes.root.side = 'root';
  return {
    version: 1,
    title: '小红书运营',
    rootId: 'root',
    settings: { layoutMode: 'bidirectional', linkStyle: 'curved' },
    nodes
  };
}

function loadAutosave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.nodes || !parsed.nodes[parsed.rootId]) return null;
    return parsed;
  } catch (error) {
    console.warn('读取自动保存失败：', error);
    return null;
  }
}

function saveAutosave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(doc));
  } catch (error) {
    console.warn('自动保存失败：', error);
  }
}

function saveAutosaveDebounced() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveAutosave, 250);
}

function snapshot() {
  return JSON.stringify(doc);
}

function restore(snapshotText) {
  doc = JSON.parse(snapshotText);
  if (!doc.nodes[selectedId]) selectedId = doc.rootId;
}

function mutate(change) {
  const before = snapshot();
  const result = change();
  if (result === false) {
    render();
    return;
  }
  history.push(before);
  if (history.length > 100) history.shift();
  future = [];
  if (vault.currentFile) vault.localDirty = true;
  render();
}

function undo() {
  if (!history.length) {
    showToast('没有可撤销的操作');
    return;
  }
  future.push(snapshot());
  restore(history.pop());
  render();
}

function redo() {
  if (!future.length) {
    showToast('没有可重做的操作');
    return;
  }
  history.push(snapshot());
  restore(future.pop());
  render();
}

function nextId() {
  idCounter += 1;
  return `n${Date.now().toString(36)}-${idCounter}`;
}

function wrapText(text, font, maxWidth) {
  const raw = String(text || '未命名').replace(/\r/g, '');
  const paragraphs = raw.split('\n');
  const lines = [];
  measureCtx.font = font;

  paragraphs.forEach((paragraph) => {
    if (!paragraph) {
      lines.push('');
      return;
    }
    let line = '';
    for (const char of paragraph) {
      const candidate = line + char;
      if (line && measureCtx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = char;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  });

  return lines.length ? lines : ['未命名'];
}

function nodeMetrics(node) {
  const isRoot = node.id === doc.rootId;
  const font = isRoot ? `600 16px ${FONT}` : `14px ${FONT}`;
  const lines = wrapText(node.text, font, TEXT_MAX_WIDTH);
  const height = Math.max(NODE_MIN_HEIGHT, lines.length * LINE_HEIGHT + PAD_Y * 2);
  return { lines, width: NODE_WIDTH, height, font, isRoot };
}

function paletteOf(node) {
  return PALETTE[node.color] || PALETTE.white;
}

function visibleChildren(node) {
  if (!node || node.collapsed) return [];
  return node.children.map((id) => doc.nodes[id]).filter(Boolean);
}

function subtreeHeight(id) {
  const node = doc.nodes[id];
  if (!node) return 0;
  const ownHeight = nodeMetrics(node).height;
  const kids = visibleChildren(node);
  if (!kids.length) return ownHeight;
  const kidsHeight = kids.reduce((sum, kid) => sum + subtreeHeight(kid.id) + V_GAP, 0) - V_GAP;
  return Math.max(ownHeight, kidsHeight);
}

function totalHeight(ids) {
  if (!ids.length) return 0;
  return ids.reduce((sum, id) => sum + subtreeHeight(id) + V_GAP, 0) - V_GAP;
}

function placeSubtree(id, side, x, y, depth) {
  const node = doc.nodes[id];
  if (!node) return;
  const metrics = nodeMetrics(node);
  node.side = side;
  node.x = x;
  node.y = y;

  const kids = visibleChildren(node);
  if (!kids.length) return;

  const maxKidWidth = Math.max(...kids.map((kid) => nodeMetrics(kid).width));
  const kidX = x + side * (metrics.width / 2 + H_GAP + maxKidWidth / 2 + depth * 4);
  const total = totalHeight(kids.map((kid) => kid.id));
  let cursor = y - total / 2;

  kids.forEach((kid) => {
    const height = subtreeHeight(kid.id);
    placeSubtree(kid.id, side, kidX, cursor + height / 2, depth + 1);
    cursor += height + V_GAP;
  });
}

function layout() {
  const settings = ensureSettings();
  if (settings.layoutMode === 'single') layoutSingle();
  else layoutBidirectional();
}

function layoutBidirectional() {
  const root = doc.nodes[doc.rootId];
  if (!root) return;
  const rootMetrics = nodeMetrics(root);
  root.side = 'root';
  root.x = 0;
  root.y = 0;

  const leftIds = [];
  const rightIds = [];
  root.children.forEach((id, index) => {
    if (index % 2 === 0) leftIds.push(id);
    else rightIds.push(id);
  });

  const childXOffset = rootMetrics.width / 2 + H_GAP;
  const leftX = -(childXOffset + NODE_WIDTH / 2);
  const rightX = childXOffset + NODE_WIDTH / 2;

  [leftIds, rightIds].forEach((ids, groupIndex) => {
    const side = groupIndex === 0 ? -1 : 1;
    const x = side < 0 ? leftX : rightX;
    const total = totalHeight(ids);
    let cursor = -total / 2;
    ids.forEach((id) => {
      const height = subtreeHeight(id);
      placeSubtree(id, side, x, cursor + height / 2, 1);
      cursor += height + V_GAP;
    });
  });
}

function layoutSingle() {
  const root = doc.nodes[doc.rootId];
  if (!root) return;
  const rootMetrics = nodeMetrics(root);
  root.side = 'right';
  root.x = 0;
  root.y = 0;

  const kids = visibleChildren(root);
  const total = totalHeight(kids.map((kid) => kid.id));
  let cursor = -total / 2;
  const childX = rootMetrics.width / 2 + H_GAP + NODE_WIDTH / 2;

  kids.forEach((kid) => {
    const height = subtreeHeight(kid.id);
    placeSubtreeSingle(kid.id, childX, cursor + height / 2, 1);
    cursor += height + V_GAP;
  });
}

function placeSubtreeSingle(id, x, y, depth) {
  const node = doc.nodes[id];
  if (!node) return;
  const metrics = nodeMetrics(node);
  node.side = 'right';
  node.x = x;
  node.y = y;

  const kids = visibleChildren(node);
  if (!kids.length) return;

  const childX = x + metrics.width / 2 + H_GAP + NODE_WIDTH / 2 + depth * 4;
  const total = totalHeight(kids.map((kid) => kid.id));
  let cursor = y - total / 2;

  kids.forEach((kid) => {
    const height = subtreeHeight(kid.id);
    placeSubtreeSingle(kid.id, childX, cursor + height / 2, depth + 1);
    cursor += height + V_GAP;
  });
}

function isVisible(id) {
  let node = doc.nodes[id];
  if (!node) return false;
  let parentId = node.parentId;
  while (parentId) {
    const parent = doc.nodes[parentId];
    if (!parent || parent.collapsed) return false;
    parentId = parent.parentId;
  }
  return true;
}

function svgEl(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => {
    if (value !== null && value !== undefined) element.setAttribute(key, String(value));
  });
  return element;
}

function appendLink(parent, child) {
  const parentMetrics = nodeMetrics(parent);
  const childMetrics = nodeMetrics(child);
  const side = (child.side === 'left' || child.x < parent.x) ? -1 : 1;
  const startX = parent.x + side * parentMetrics.width / 2;
  const endX = child.x - side * childMetrics.width / 2;
  const startY = parent.y;
  const endY = child.y;
  const dx = Math.abs(endX - startX);
  const control = Math.max(28, dx * 0.45);
  const midX = (startX + endX) / 2;
  const linkStyle = ensureSettings().linkStyle;
  const dir1 = Math.sign(midX - startX) || side;
  const dir2 = Math.sign(endX - midX) || dir1;
  const vDir = Math.sign(endY - startY) || 1;
  const radius = Math.min(12, Math.abs(midX - startX) / 2, Math.abs(endY - startY) / 2, Math.abs(endX - midX) / 2);
  const orthogonalData = radius < 1
    ? `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`
    : `M ${startX} ${startY} L ${midX - dir1 * radius} ${startY} Q ${midX} ${startY} ${midX} ${startY + vDir * radius} L ${midX} ${endY - vDir * radius} Q ${midX} ${endY} ${midX + dir2 * radius} ${endY} L ${endX} ${endY}`;
  const pathData = linkStyle === 'orthogonal'
    ? orthogonalData
    : `M ${startX} ${startY} C ${startX + side * control} ${startY}, ${endX - side * control} ${endY}, ${endX} ${endY}`;

  const path = svgEl('path', {
    d: pathData,
    fill: 'none',
    stroke: paletteOf(child).link,
    'stroke-width': child.color === 'yellow' ? 2 : 1.5,
    'stroke-linecap': 'round',
    'pointer-events': 'none'
  });

  if (searchQuery && !child.text.toLowerCase().includes(searchQuery)) {
    path.setAttribute('opacity', '0.3');
  }
  linksLayer.appendChild(path);

  const dot = svgEl('circle', {
    cx: endX,
    cy: endY,
    r: 3,
    fill: '#ffffff',
    stroke: paletteOf(child).link,
    'stroke-width': 1.4,
    'pointer-events': 'none'
  });
  linksLayer.appendChild(dot);
}

function appendNode(node) {
  const metrics = nodeMetrics(node);
  const palette = paletteOf(node);
  const isSelected = node.id === selectedId;
  const isMatch = searchQuery && node.text.toLowerCase().includes(searchQuery);
  const isDimmed = searchQuery && !isMatch;

  const group = svgEl('g', {
    class: 'mind-node',
    'data-id': node.id,
    transform: `translate(${node.x - metrics.width / 2} ${node.y - metrics.height / 2})`,
    opacity: isDimmed ? 0.34 : 1
  });

  const rect = svgEl('rect', {
    x: 0,
    y: 0,
    width: metrics.width,
    height: metrics.height,
    rx: 9,
    ry: 9,
    fill: palette.fill,
    stroke: isMatch ? '#e9a100' : (isSelected ? '#2f8fc7' : palette.stroke),
    'stroke-width': isSelected || isMatch ? 2 : 1.2
  });
  group.appendChild(rect);

  if (node.id === editingId) {
    const foreignObject = svgEl('foreignObject', {
      x: 0,
      y: 0,
      width: metrics.width,
      height: metrics.height
    });
    const editor = document.createElement('div');
    editor.className = 'node-inline-editor';
    editor.setAttribute('contenteditable', 'true');
    editor.setAttribute('spellcheck', 'false');
    editor.style.cssText = [
      'width:100%',
      'height:100%',
      'box-sizing:border-box',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'text-align:center',
      'padding:6px 12px',
      'outline:none',
      'border:0',
      'background:transparent',
      `color:${metrics.isRoot ? '#17547a' : '#2b3a4d'}`,
      `font:${metrics.isRoot ? '600 16px' : '500 14px'} ${FONT}`,
      `line-height:${LINE_HEIGHT}px`,
      'white-space:pre-wrap',
      'word-break:break-all',
      'overflow:hidden'
    ].join(';');
    editor.textContent = node.text;
    foreignObject.appendChild(editor);
    group.appendChild(foreignObject);
  } else {
    const text = svgEl('text', {
      x: metrics.width / 2,
      y: metrics.height / 2 - (metrics.lines.length - 1) * LINE_HEIGHT / 2 + 5,
      'text-anchor': 'middle',
      fill: metrics.isRoot ? '#17547a' : '#2b3a4d',
      'font-size': metrics.isRoot ? 16 : 14,
      'font-weight': metrics.isRoot ? 600 : 500,
      'font-family': FONT,
      'pointer-events': 'none'
    });

    metrics.lines.forEach((line, index) => {
      const tspan = svgEl('tspan', { x: metrics.width / 2, dy: index === 0 ? 0 : LINE_HEIGHT });
      tspan.textContent = line;
      text.appendChild(tspan);
    });
    group.appendChild(text);
  }

  if (node.link) {
    const settings = ensureSettings();
    const isLeft = settings.layoutMode === 'bidirectional' && (node.side === 'left' || node.side === -1);
    const badgeX = isLeft ? 12 : metrics.width - 12;
    const badgeGroup = svgEl('g', {
      class: 'node-badge',
      'data-action': 'node-link',
      'data-id': node.id,
      transform: `translate(${badgeX} ${metrics.height})`,
      opacity: isDimmed ? 0.34 : 1
    });
    const title = svgEl('title');
    title.textContent = node.link;
    badgeGroup.appendChild(title);
    badgeGroup.appendChild(svgEl('circle', {
      cx: 0,
      cy: 0,
      r: 10,
      fill: 'transparent',
      'pointer-events': 'all'
    }));
    const icon = svgEl('g', {
      transform: 'translate(-9 -9) scale(0.75)',
      fill: '#1e2a78',
      'pointer-events': 'none'
    });
    icon.appendChild(svgEl('path', {
      d: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z'
    }));
    badgeGroup.appendChild(icon);
    group.appendChild(badgeGroup);
  }

  if (node.children.length) {
    const parentNode = doc.nodes[node.parentId];
    const toggleSide = node.id === doc.rootId ? 1 : (parentNode && node.x < parentNode.x ? 1 : -1);
    const toggleX = toggleSide > 0 ? metrics.width + 7 : -7;
    const toggle = svgEl('g', {
      class: 'node-toggle',
      'data-action': 'toggle',
      'data-id': node.id,
      transform: `translate(${toggleX} ${metrics.height / 2})`,
      opacity: isDimmed ? 0.34 : 1
    });
    toggle.appendChild(svgEl('circle', {
      cx: 0,
      cy: 0,
      r: 8,
      fill: '#ffffff',
      stroke: isSelected ? '#2f8fc7' : '#b9c6d4',
      'stroke-width': 1.2
    }));
    const mark = svgEl('text', {
      x: 0,
      y: 4,
      'text-anchor': 'middle',
      fill: '#66788b',
      'font-size': 12,
      'font-family': FONT,
      'pointer-events': 'none'
    });
    mark.textContent = node.collapsed ? '+' : '−';
    toggle.appendChild(mark);
    group.appendChild(toggle);
  }

  nodesLayer.appendChild(group);
}

function syncSettingsUI() {
  if (!layoutModeSelect || !linkStyleSelect) return;
  const settings = ensureSettings();
  layoutModeSelect.value = settings.layoutMode;
  linkStyleSelect.value = settings.linkStyle;
}

function setSyncState(state) {
  vault.syncState = state;
  if (!syncStateEl) return;
  const labels = { synced: '已同步', external: '外部已更新', conflict: '冲突待处理' };
  syncStateEl.textContent = labels[state] || '';
  syncStateEl.className = `sync-state ${state}`;
  syncStateEl.title = state === 'synced'
    ? '导图已与磁盘文件同步'
    : state === 'external'
      ? '检测到外部修改，可点击文件树中的标记重新载入'
      : '本地改动与外部修改冲突，已暂停自动保存';
}

function updateStatus() {
  const total = Object.keys(doc.nodes).length;
  const visible = Object.keys(doc.nodes).filter(isVisible).length;
  const settings = ensureSettings();
  if (statusStats) statusStats.textContent = `节点 ${total} · 可见 ${visible} · 缩放 ${Math.round(viewport.scale * 100)}%`;
  statusMode.textContent = `${autoArrange ? '自动排列' : '手动排列'} · ${settings.layoutMode === 'single' ? '单向' : '双向'} · ${settings.linkStyle === 'orthogonal' ? '折线' : '曲线'}`;
  document.title = `${doc.title || '未命名'} - MindMaster`;
}

function applyViewport() {
  viewportEl.setAttribute('transform', `translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`);
  refreshNodeTooltip();
  updateStatus();
}

function render() {
  viewportEl.setAttribute('transform', `translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`);
  linksLayer.textContent = '';
  nodesLayer.textContent = '';

  Object.values(doc.nodes).forEach((node) => {
    if (!isVisible(node.id)) return;
    const parent = doc.nodes[node.parentId];
    if (parent && isVisible(parent.id)) appendLink(parent, node);
  });

  Object.values(doc.nodes).forEach((node) => {
    if (isVisible(node.id)) appendNode(node);
  });

  syncSettingsUI();
  syncNodePanel();
  refreshNodeTooltip();
  updateStatus();
  saveAutosaveDebounced();
  // 所有改图路径（含行内编辑、拖拽、撤销）统一在这里按实际落盘内容判定脏状态，
  // 避免某条路径漏设 localDirty 导致自动保存被跳过；纯坐标变化不算未保存内容。
  if (vault.currentFile && vault.lastSavedContent !== null) {
    vault.localDirty = currentFileContent() !== vault.lastSavedContent;
  }
  queueFileSave();
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// 自定义模态输入框 / 确认框 / 选择框，替代 Electron 不支持的 window.prompt / window.confirm
let modalResolve = null;
let modalMode = 'confirm';
function closeModal(value) {
  if (!modalResolve) return;
  const resolve = modalResolve;
  modalResolve = null;
  modalBackdropEl.classList.add('hidden');
  resolve(value);
}
function showModal({ title, message = '', input = false, options = null, defaultValue = '', okText = '确定' }) {
  return new Promise((resolve) => {
    modalResolve = resolve;
    modalMode = options ? 'select' : (input ? 'input' : 'confirm');
    modalBoxEl.classList.toggle('wide', modalMode === 'select');
    modalTitleEl.textContent = title;
    modalMessageEl.textContent = message;
    modalMessageEl.classList.toggle('hidden', !message);
    modalInputEl.classList.toggle('hidden', !input);
    modalInputEl.value = defaultValue;
    modalSelectEl.classList.toggle('hidden', modalMode !== 'select');
    modalSelectEl.textContent = '';
    if (options) {
      options.forEach((value, index) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        if (index === 0) option.selected = true;
        modalSelectEl.appendChild(option);
      });
    }
    modalOkBtn.textContent = okText;
    modalBackdropEl.classList.remove('hidden');
    if (modalMode === 'input') {
      modalInputEl.focus();
      modalInputEl.select();
    } else if (modalMode === 'select') {
      modalSelectEl.focus();
    } else {
      modalOkBtn.focus();
    }
  });
}
function askText(title, defaultValue = '') {
  return showModal({ title, input: true, defaultValue });
}
function askConfirm(message) {
  return showModal({ title: '请确认', message, okText: '确定' }).then((v) => v === true);
}
function askChoice(title, message, options, okText = '链接') {
  return showModal({ title, message, options, okText }).then((v) => v || null);
}
modalOkBtn.addEventListener('click', () => {
  if (modalMode === 'input') closeModal(modalInputEl.value);
  else if (modalMode === 'select') closeModal(modalSelectEl.value);
  else closeModal(true);
});
modalCancelBtn.addEventListener('click', () => closeModal(null));
modalBackdropEl.addEventListener('pointerdown', (event) => {
  if (event.target === modalBackdropEl) closeModal(null);
});
modalInputEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); modalOkBtn.click(); }
  else if (event.key === 'Escape') { event.preventDefault(); closeModal(null); }
});
modalSelectEl.addEventListener('dblclick', () => modalOkBtn.click());
modalSelectEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); modalOkBtn.click(); }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modalBackdropEl.classList.contains('hidden')) closeModal(null);
});

function clearTooltipHideTimer() {
  clearTimeout(tooltipHideTimer);
  tooltipHideTimer = null;
}

function hideNodeTooltip(force = false) {
  if (!nodeTooltipEl) return;
  clearTooltipHideTimer();
  if (pinnedTooltipNodeId && !force) return;
  nodeTooltipEl.classList.add('hidden');
  nodeTooltipEl.classList.remove('pinned');
  delete nodeTooltipEl.dataset.nodeId;
}

function scheduleHideNodeTooltip() {
  if (pinnedTooltipNodeId) return;
  clearTooltipHideTimer();
  tooltipHideTimer = setTimeout(() => hideNodeTooltip(true), 180);
}

function positionNodeTooltip(nodeElement) {
  if (!nodeTooltipEl || nodeTooltipEl.classList.contains('hidden') || !nodeElement) return;
  const stageRect = stage.getBoundingClientRect();
  const nodeRect = nodeElement.getBoundingClientRect();
  const gap = 14;
  const margin = 8;
  const id = nodeTooltipEl.dataset.nodeId;
  const node = id ? doc.nodes[id] : null;
  const isLeft = !!(node && doc.settings && doc.settings.layoutMode === 'bidirectional'
    && (node.side === 'left' || node.side === -1));

  // 气泡始终显示在节点外侧：左侧节点在左边，右侧节点在右边。
  // 宽度自适应外侧可用空间，保证气泡不会压到节点文字上。
  nodeTooltipEl.style.width = '';
  const baseWidth = nodeTooltipEl.offsetWidth;
  const spaceLeft = nodeRect.left - stageRect.left - gap - margin;
  const spaceRight = stageRect.width - (nodeRect.right - stageRect.left) - gap - margin;
  const available = isLeft ? spaceLeft : spaceRight;
  const width = Math.max(180, Math.min(baseWidth, available));
  nodeTooltipEl.style.width = `${width}px`;
  const tooltipWidth = nodeTooltipEl.offsetWidth;
  const tooltipHeight = nodeTooltipEl.offsetHeight;

  let left = isLeft
    ? nodeRect.left - stageRect.left - tooltipWidth - gap
    : nodeRect.right - stageRect.left + gap;
  left = Math.max(margin, Math.min(left, stageRect.width - tooltipWidth - margin));
  let top = nodeRect.top - stageRect.top + Math.max(0, (nodeRect.height - tooltipHeight) / 2);
  top = Math.max(margin, Math.min(top, stageRect.height - tooltipHeight - margin));
  nodeTooltipEl.style.left = `${left}px`;
  nodeTooltipEl.style.top = `${top}px`;
}

function refreshNodeTooltip() {
  if (!nodeTooltipEl || nodeTooltipEl.classList.contains('hidden')) return;
  const id = nodeTooltipEl.dataset.nodeId;
  if (!id) return;
  const nodeElement = nodesLayer.querySelector(`.mind-node[data-id="${id}"]`);
  if (!nodeElement) {
    if (pinnedTooltipNodeId === id) pinnedTooltipNodeId = null;
    hideNodeTooltip(true);
    return;
  }
  positionNodeTooltip(nodeElement);
}

function updateTooltipPinState() {
  const id = nodeTooltipEl.dataset.nodeId;
  const pinned = !!id && pinnedTooltipNodeId === id;
  nodeTooltipEl.classList.toggle('pinned', pinned);
  const button = nodeTooltipEl.querySelector('.tooltip-pin');
  if (button) button.title = pinned ? '取消钉住' : '钉住备注';
}

function showNodeTooltip(node, nodeElement) {
  if (!nodeTooltipEl || !node || !node.note) return;
  if (pinnedTooltipNodeId && pinnedTooltipNodeId !== node.id) return;
  clearTooltipHideTimer();
  nodeTooltipEl.dataset.nodeId = node.id;
  nodeTooltipTextEl.textContent = node.note;
  nodeTooltipEl.classList.remove('hidden');
  positionNodeTooltip(nodeElement);
  updateTooltipPinState();
}

function toggleNodeTooltipPin() {
  const id = nodeTooltipEl.dataset.nodeId;
  if (!id) return;
  if (pinnedTooltipNodeId === id) {
    pinnedTooltipNodeId = null;
    hideNodeTooltip(true);
    return;
  }
  pinnedTooltipNodeId = id;
  updateTooltipPinState();
  showToast('备注已钉住，再次点击图钉可取消');
}

let nodePanelTimer = null;
let nodePanelDirty = false;

function syncNodePanel() {
  if (!nodePanelEl || nodePanelEl.classList.contains('hidden')) return;
  const node = doc.nodes[selectedId];
  if (!node) {
    nodePanelEl.classList.add('hidden');
    return;
  }
  const label = String(node.text || '').replace(/\s+/g, ' ').slice(0, 18);
  nodePanelTitle.textContent = label ? `节点属性 · ${label}` : '节点属性';
  if (!nodePanelDirty) nodeLinkInput.value = node.link || '';
  if (!nodePanelDirty) nodeNoteInput.value = node.note || '';
}

function commitNodeProps() {
  clearTimeout(nodePanelTimer);
  const node = doc.nodes[selectedId];
  if (!node) return;
  const link = nodeLinkInput.value.trim();
  const note = nodeNoteInput.value;
  // 硬拦截：绑定的导图里，本地链接必须来自文档目录（网址豁免）
  const check = validateLinkForDocDir(link);
  if (!check.ok) {
    showToast(check.reason);
    syncNodePanel();
    return;
  }
  const safeLink = check.value;
  if ((node.link || '') === safeLink && (node.note || '') === note) {
    nodePanelDirty = false;
    syncNodePanel();
    return;
  }
  const active = document.activeElement;
  const caret = (active === nodeLinkInput || active === nodeNoteInput) ? active.selectionStart : null;
  nodePanelDirty = false;
  mutate(() => {
    node.link = safeLink;
    node.note = note;
  });
  if (active === nodeLinkInput || active === nodeNoteInput) {
    active.focus();
    if (caret !== null) active.setSelectionRange(caret, caret);
  }
}

function scheduleNodePropsCommit() {
  nodePanelDirty = true;
  clearTimeout(nodePanelTimer);
  nodePanelTimer = setTimeout(commitNodeProps, 400);
}

function toggleNodePanel(force) {
  const show = typeof force === 'boolean' ? force : nodePanelEl.classList.contains('hidden');
  if (!show && nodePanelDirty) commitNodeProps();
  nodePanelEl.classList.toggle('hidden', !show);
  if (show) {
    nodePanelDirty = false;
    syncNodePanel();
    nodeLinkInput.focus();
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 把绝对路径转成可加载的 file URL，逐段编码以兼容中文与空格
function toFileUrl(pathLike) {
  const parts = String(pathLike || '').replace(/\\/g, '/').split('/');
  const out = [];
  parts.forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') { out.pop(); return; }
    out.push(part);
  });
  if (!out.length) return '';
  const encoded = out
    .map((segment, index) => (index === 0 && /^[a-z]:$/i.test(segment) ? segment : encodeURIComponent(segment)))
    .join('/');
  return `file:///${encoded}`;
}

// 把 md 里的图片路径解析成可加载的本地 file URL；网络图与 data URI 原样保留
function resolveMdImageSrc(src) {
  // renderInlineMarkdown 先做了 escapeHtml，src 可能含 &amp; 等实体，需还原成真实字符
  // （如图片目录名含 & 时，转义成 &amp; 会被当成目录名编码进 URL 导致加载失败）
  const raw = unescapeInlineText(String(src || '').trim());
  if (!raw || /^(https?:|data:|file:)/i.test(raw)) return raw;

  if (!mdState || !mdState.filePath) return raw;
  const base = parentDir(mdState.filePath);
  const combined = /^[a-z]:/i.test(raw) || raw.startsWith('/') ? raw : `${base}/${raw.replace(/^\.\//, '')}`;
  return toFileUrl(combined) || raw;
}

// Obsidian 的 ![[...]] 图片：优先在「附件文件夹」（相对仓库根的图片目录）里按文件名查找，
// 找不到再退回全仓库按文件名/相对路径查找。索引基于 vault.tree，缓存到 tree 或图片目录变化为止。
const WIKI_IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
let wikiImageCache = { tree: null, imageDir: null, byName: null, byRel: null, attachName: null, attachRel: null };

// renderInlineMarkdown 先做了 escapeHtml，这里把常见实体还原，避免文件名含 & < > " 时匹配失败
function unescapeInlineText(text) {
  return String(text)
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function buildWikiImageIndex() {
  const imageDir = String(vault.imageDir || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '');
  if (wikiImageCache.tree === vault.tree && wikiImageCache.imageDir === imageDir && wikiImageCache.byName) {
    return wikiImageCache;
  }
  const byName = new Map();   // 全库：文件名(小写) -> 绝对路径
  const byRel = new Map();    // 全库：仓库相对路径(小写) -> 绝对路径
  const attachName = new Map(); // 附件目录内：文件名(小写) -> 绝对路径
  const attachRel = new Map();  // 附件目录内：仓库相对路径 / 相对附件目录路径(小写) -> 绝对路径
  const root = String(vault.path || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const attachPrefix = imageDir && root ? `${root}/${imageDir.toLowerCase()}` : '';
  const walk = (items) => {
    (items || []).forEach((item) => {
      if (item.type === 'dir') {
        walk(item.children || []);
      } else if (item.type === 'file' && WIKI_IMAGE_EXT.test(item.name)) {
        const abs = String(item.path || '').replace(/\\/g, '/');
        const lowerAbs = abs.toLowerCase();
        const name = item.name.toLowerCase();
        if (!byName.has(name)) byName.set(name, abs);
        let relRoot = '';
        if (root && lowerAbs.startsWith(`${root}/`)) {
          relRoot = abs.slice(root.length + 1).toLowerCase();
          if (!byRel.has(relRoot)) byRel.set(relRoot, abs);
        }
        if (attachPrefix && lowerAbs.startsWith(`${attachPrefix}/`)) {
          if (!attachName.has(name)) attachName.set(name, abs);
          if (relRoot && !attachRel.has(relRoot)) attachRel.set(relRoot, abs);
          const relAttach = lowerAbs.slice(attachPrefix.length + 1);
          if (!attachRel.has(relAttach)) attachRel.set(relAttach, abs);
        }
      }
    });
  };
  walk(vault.tree || []);
  wikiImageCache = { tree: vault.tree, imageDir, byName, byRel, attachName, attachRel };
  return wikiImageCache;
}

// 解析 ![[target|alias]]：target 可为文件名或仓库相对路径；alias 可为尺寸或替代文本。
function resolveWikiImage(target) {
  const raw = unescapeInlineText(String(target || '').trim());
  if (!raw) return null;
  const pipe = raw.indexOf('|');
  const linkPart = (pipe >= 0 ? raw.slice(0, pipe) : raw).trim();
  const alias = pipe >= 0 ? raw.slice(pipe + 1).trim() : '';
  const clean = linkPart.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!clean) return null;
  const index = buildWikiImageIndex();
  const norm = clean.toLowerCase();
  const base = norm.split('/').pop();
  const noExt = norm.replace(/\.[^.]+$/, '');
  const baseNoExt = base.replace(/\.[^.]+$/, '');
  // 1) 附件目录优先（Obsidian 语义）
  let abs = index.attachRel.get(norm) || index.attachName.get(base) || null;
  if (!abs) {
    for (const [name, path] of index.attachName) {
      if (name.replace(/\.[^.]+$/, '') === baseNoExt) { abs = path; break; }
    }
  }
  // 2) 全库兜底
  if (!abs) abs = index.byRel.get(norm) || index.byName.get(base) || null;
  if (!abs) {
    for (const [name, path] of index.byName) {
      if (name.replace(/\.[^.]+$/, '') === baseNoExt) { abs = path; break; }
    }
  }
  if (!abs) return null;
  return { src: toFileUrl(abs), alias };
}

function renderInlineMarkdown(text) {
  let html = escapeHtml(text);
  // Obsidian 嵌入图片 ![[file.png]] / ![[folder/file.png|300]]，先于标准图片与链接处理。
  html = html.replace(/!\[\[([^\]]+)\]\]/g, (match, inner) => {
    const resolved = resolveWikiImage(inner);
    if (!resolved) return match; // 仓库内找不到时保留原始文本，不破坏内容
    const alias = resolved.alias; // inner 已经过 escapeHtml，此处 alias 是安全的文本
    const size = /^(\d+)(?:x(\d+))?$/i.exec(alias);
    let attrs = '';
    let alt = alias;
    if (size) {
      if (size[1]) attrs += ` width="${size[1]}"`;
      if (size[2]) attrs += ` height="${size[2]}"`;
      alt = String(inner).split('|')[0].replace(/\\/g, '/').split('/').pop();
    }
    return `<img src="${resolved.src}" alt="${alt}" loading="lazy"${attrs} />`;
  });
  // 图片要先于普通链接处理，否则 ![alt](src) 会被当成链接误渲染
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match, alt, src) => {
    return `<img src="${resolveMdImageSrc(src)}" alt="${alt}" loading="lazy" />`;
  });
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, href) => {
    if (!/^(https?:\/\/|mailto:|#)/i.test(href)) return match;
    return `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
  });
  return html;
}

function renderMarkdown(source) {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let paragraph = [];
  let listType = null;
  let inCode = false;
  let codeLines = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    out.push(`<p>${renderInlineMarkdown(paragraph.join(' '))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!listType) return;
    out.push(`<${listType}>${listMarkup.join('')}</${listType}>`);
    listType = null;
    listMarkup = [];
  };
  let listMarkup = [];

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      flushParagraph();
      flushList();
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
      }
      inCode = !inCode;
      i++;
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      out.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flushParagraph();
      if (listType !== 'ul') flushList();
      listType = 'ul';
      listMarkup.push(`<li>${renderInlineMarkdown(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
      i++;
      continue;
    }
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ordered) {
      flushParagraph();
      if (listType !== 'ol') flushList();
      listType = 'ol';
      listMarkup.push(`<li>${renderInlineMarkdown(ordered[1])}</li>`);
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushParagraph();
      flushList();
      out.push(`<blockquote>${renderInlineMarkdown(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
      i++;
      continue;
    }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
      flushParagraph();
      flushList();
      out.push('<hr>');
      i++;
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      i++;
      continue;
    }
    flushList();
    paragraph.push(line.trim());
    i++;
  }
  flushParagraph();
  flushList();
  if (inCode && codeLines.length) out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  return out.join('\n');
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(new Error('读取剪贴板图片失败'));
    reader.readAsDataURL(file);
  });
}

// Ctrl+V：剪贴板里是图片时保存到配置目录，并在光标处插入 Markdown 图片语法
async function pasteImageFromClipboard(event) {
  if (!mdState || mdState.mode !== 'edit' || !window.mindApi) return;
  const items = Array.from((event.clipboardData && event.clipboardData.items) || []);
  const imageItem = items.find((item) => item.kind === 'file' && /^image\//i.test(item.type));
  if (!imageItem) return;
  const file = imageItem.getAsFile();
  if (!file) return;
  event.preventDefault();
  try {
    if (!vault.imageDir) {
      showToast('请先在「图片目录」中设置保存位置');
      return;
    }
    if (file.size > 10 * 1024 * 1024) throw new Error('图片过大（上限 10 MB）');
    const data = await fileToBase64(file);
    if (!data) throw new Error('图片读取失败');
    const result = await mindApi.saveImage({
      data,
      mime: file.type || 'image/png',
      mdPath: mdState.filePath
    });
    if (!result.ok) throw new Error(result.error || '图片保存失败');
    const markdown = `![图片](${result.relPath})`;
    const start = mdEditorEl.selectionStart;
    const end = mdEditorEl.selectionEnd;
    const before = mdEditorEl.value.slice(0, start);
    const after = mdEditorEl.value.slice(end);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const suffix = after && !after.startsWith('\n') ? '\n' : '';
    mdEditorEl.value = `${before}${prefix}${markdown}${suffix}${after}`;
    const caret = before.length + prefix.length + markdown.length + suffix.length;
    mdEditorEl.setSelectionRange(caret, caret);
    mdEditorEl.dispatchEvent(new Event('input', { bubbles: true }));
    showToast(`已粘贴图片：${result.relPath}`);
  } catch (error) {
    showToast(`粘贴图片失败：${error.message}`);
  }
}

function setMdDirty(dirty) {
  if (!mdState) return;
  mdState.dirty = dirty;
  mdSaveStateEl.textContent = dirty ? '未保存' : '已保存';
  mdSaveStateEl.classList.toggle('dirty', dirty);
}

function updateMdPreview() {
  if (!mdState) return;
  mdPreviewEl.innerHTML = renderMarkdown(mdEditorEl.value);
}

function setMdMode(mode) {
  if (!mdState) return;
  mdState.mode = mode;
  if (mode === 'preview') updateMdPreview();
  mdEditorEl.classList.toggle('hidden', mode === 'preview');
  mdPreviewEl.classList.toggle('hidden', mode !== 'preview');
  const button = document.querySelector('#md-viewer [data-command="toggleMdMode"]');
  if (button) button.textContent = mode === 'preview' ? '编辑' : '预览';
}

async function openMarkdownFile(filePath, preloaded, mode = 'edit') {
  if (!window.mindApi) {
    showToast('当前环境无法读取文件');
    return;
  }
  const result = preloaded || await window.mindApi.readMarkdown(filePath);
  if (!result.ok) throw new Error(result.error || '读取失败');
  const initialMode = mode === 'preview' ? 'preview' : 'edit';
  mdState = {
    filePath: result.filePath,
    displayPath: pathBase(result.filePath),
    mtime: result.mtime,
    dirty: false,
    mode: initialMode
  };
  mdTitleEl.textContent = mdState.displayPath;
  mdTitleEl.title = mdState.filePath;
  mdEditorEl.value = result.content || '';
  setMdDirty(false);
  mdViewerEl.classList.remove('hidden');
  setMdMode(initialMode);
  if (initialMode === 'edit') mdEditorEl.focus();
  showToast(`已打开：${mdState.displayPath}`);
}

async function saveMarkdownFile(options = {}) {
  if (!mdState) return false;
  if (!mdState.dirty && !options.force) {
    showToast('没有未保存的改动');
    return true;
  }
  const result = await window.mindApi.writeMarkdown(mdState.filePath, mdEditorEl.value, mdState.mtime);
  if (!result.ok) {
    if (result.conflict) {
      const overwrite = await askConfirm('文件已被外部修改，是否用当前内容覆盖？\n取消将保留磁盘上的版本。');
      if (!overwrite) return false;
      const forced = await window.mindApi.writeMarkdown(mdState.filePath, mdEditorEl.value);
      if (!forced.ok) throw new Error(forced.error || '保存失败');
      mdState.mtime = forced.mtime;
      setMdDirty(false);
      showToast('已覆盖保存');
      return true;
    }
    throw new Error(result.error || '保存失败');
  }
  mdState.mtime = result.mtime;
  setMdDirty(false);
  showToast('已保存 Markdown 文件');
  return true;
}

async function closeMarkdownViewer() {
  if (!mdState) return;
  if (mdState.dirty) {
    const choice = await askConfirm('有未保存的改动。确定要返回导图吗？\n\n确定 = 放弃改动并返回\n取消 = 留在编辑器');
    if (!choice) return;
  }
  clearTimeout(mdSaveTimer);
  mdState = null;
  mdViewerEl.classList.add('hidden');
  mdPreviewEl.textContent = '';
}

async function openNodeLink(options = {}) {
  const node = doc.nodes[selectedId];
  if (!node) {
    showToast('请先选择一个节点');
    return;
  }
  // 只有属性面板可见时，输入框内容才是当前编辑值；面板关闭时直接读取节点数据。
  if (!nodePanelEl.classList.contains('hidden') && nodePanelDirty) commitNodeProps();
  const target = doc.nodes[selectedId].link;
  if (!target) {
    showToast('该节点还没有链接');
    return;
  }
  if (!window.mindApi) {
    showToast('当前环境无法打开链接');
    return;
  }
  const resolved = await mindApi.readMarkdown(target).catch(() => null);
  if (doc.nodes[selectedId] !== node || node.link !== target) return;
  if (resolved && resolved.ok) {
    if (window.MindFormat.isMindMap(resolved.content)) {
      if (samePath(resolved.filePath, vault.currentFile)) {
        showToast('已在当前导图');
        return;
      }
      try {
        await openVaultFile(resolved.filePath, { linkedMap: true });
      } catch (error) {
        showToast(`打开导图失败：${error.message}`);
      }
      return;
    }
    await openMarkdownFile(target, resolved, options.preview ? 'preview' : 'edit');
    return;
  }
  const result = await mindApi.openLink(target);
  if (!result.ok) showToast(`打开失败：${result.error || '未知错误'}`);
}

// ===== 导图文档目录：网址豁免、目录外硬拦截、相对路径存储 =====
function getDocDir() {
  return String((doc && doc.docDir) || '').trim();
}

function isWebLink(value) {
  return /^(https?|mailto):/i.test(String(value || '').trim());
}

function normalizeRelPath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

// 把任意本地路径（绝对或相对）归一化为相对仓库根的路径；无法归一时返回 null。
function toVaultRelative(value) {
  let p = String(value || '').trim();
  if (!p || isWebLink(p)) return null;
  const abs = normalizeRelPath(p);
  const root = normalizeRelPath(vault.path || '').replace(/\/+$/, '');
  if (!root) return null;
  const lower = abs.toLowerCase();
  const rootLower = root.toLowerCase();
  if (lower.startsWith(rootLower + '/')) return abs.slice(root.length + 1);
  if (lower === rootLower) return '';
  // 已经是相对路径
  if (!/^[a-z]:/i.test(p) && !p.startsWith('/')) return abs;
  return null;
}

// docDir 存的是相对仓库根的路径，打开目录/文件时换算成绝对路径
function docDirAbsolute(docDir) {
  const rel = normalizeRelPath(docDir).replace(/\/+$/, '');
  if (!rel) return '';
  if (/^[a-z]:/i.test(rel) || rel.startsWith('/')) return rel;
  if (!vault.path) return '';
  return `${vault.path.replace(/[\\/]+$/, '')}/${rel}`;
}

// 硬拦截：返回 { ok, value, reason }。网址豁免；未绑定目录时不限制本地路径。
function validateLinkForDocDir(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return { ok: true, value: '' };
  if (isWebLink(value)) return { ok: true, value };
  const docDir = getDocDir();
  if (!docDir) return { ok: true, value }; // 未绑定目录，保持原有自由链接行为
  const rel = toVaultRelative(value);
  if (!rel) return { ok: false, reason: '无法解析该本地路径，请从绑定目录中选择文档' };
  const dir = normalizeRelPath(docDir).replace(/\/+$/, '').toLowerCase();
  const relLower = rel.toLowerCase();
  if (relLower !== dir && !relLower.startsWith(dir + '/')) {
    return { ok: false, reason: `链接必须来自导图文档目录「${docDir}」` };
  }
  return { ok: true, value: rel };
}

// 读取指定导图 md 绑定的文档目录（用于右键菜单显示状态）
async function readDocDirOfFile(filePath) {
  if (!window.mindApi || isJsonFile(filePath)) return '';
  const result = await mindApi.vaultRead(filePath);
  if (!result.ok) return '';
  const parsed = window.MindFormat.parse(result.content, pathBase(filePath));
  return parsed ? String(parsed.docDir || '').trim() : '';
}

// 对指定导图设置/清除 docDir。当前打开的导图走内存文档并立即保存，其他导图直接改写文件。
async function setDocDirForFile(filePath, value) {
  if (!window.mindApi || !vault.path) throw new Error('请先选择仓库');
  if (isJsonFile(filePath)) throw new Error('JSON 导图不支持绑定目录，请先转换为 Markdown');
  const rel = String(value || '').trim();
  const isCurrent = samePath(filePath, vault.currentFile);

  let nodes;
  if (isCurrent) {
    mutate(() => {
      doc.docDir = rel;
    });
    const saved = await saveCurrentFile({ manual: true });
    if (!saved) throw new Error('保存失败');
    nodes = Object.values(doc.nodes);
  } else {
    const result = await mindApi.vaultRead(filePath);
    if (!result.ok) throw new Error(result.error || '读取导图失败');
    const parsed = window.MindFormat.parse(result.content, pathBase(filePath));
    if (!parsed) throw new Error('不是有效的 Markdown 导图');
    parsed.docDir = rel;
    const written = await mindApi.vaultWrite(filePath, window.MindFormat.serialize(parsed), result.mtimeMs);
    if (!written.ok) throw new Error(written.error || '写入失败');
    nodes = Object.values(parsed.nodes);
  }

  if (!rel) {
    showToast('已清除该导图的文档目录绑定');
    return;
  }
  // 绑定后检查已有链接：网址豁免，目录外的本地链接给出提示（不擅自清除）
  const dir = normalizeRelPath(rel).replace(/\/+$/, '').toLowerCase();
  const outside = nodes.filter((node) => {
    if (!node.link || isWebLink(node.link)) return false;
    const nodeRel = toVaultRelative(node.link);
    return !nodeRel || !(nodeRel.toLowerCase() === dir || nodeRel.toLowerCase().startsWith(dir + '/'));
  }).length;
  showToast(outside
    ? `已绑定目录：${rel}（有 ${outside} 个节点链接位于目录外，请检查）`
    : `已绑定目录：${rel}`);
}

let treeMenuTarget = null;
function hideTreeContextMenu() {
  treeContextMenuEl.classList.add('hidden');
}

async function showTreeContextMenu(event, item) {
  treeMenuTarget = { path: item.path, type: item.type, name: item.name };
  const menu = treeContextMenuEl;
  menu.querySelectorAll('[data-tree-command]').forEach((button) => button.classList.add('hidden'));
  const show = (command) => {
    const button = menu.querySelector(`[data-tree-command="${command}"]`);
    if (button) button.classList.remove('hidden');
  };
  show('rename');
  show('delete');
  const isDir = item.type === 'dir';
  if (isDir) {
    show('hideDir');
  } else if (/\.(md|markdown)$/i.test(item.name)) {
    const bound = await readDocDirOfFile(item.path);
    const stillCurrent = treeMenuTarget && samePath(treeMenuTarget.path, item.path);
    if (stillCurrent && bound) {
      const info = menu.querySelector('[data-tree-command="docDirInfo"]');
      if (info) {
        info.textContent = `文档目录：${bound}`;
        info.title = bound;
      }
      show('docDirInfo');
      show('clearDocDir');
      show('openDocDir');
    } else if (stillCurrent) {
      show('bindDocDir');
    }
    show('openFileDir');
  }
  menu.classList.remove('hidden');
  const x = Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8);
  const y = Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8);
  menu.style.left = `${Math.max(4, x)}px`;
  menu.style.top = `${Math.max(4, y)}px`;
}

async function pickNodeLink() {
  if (!window.mindApi) return;
  if (!getDocDir()) {
    // 未绑定目录：沿用原有系统文件选择器
    const result = await mindApi.pickLinkFile();
    if (result.canceled) return;
    if (!result.ok) throw new Error(result.error || '选择文件失败');
    nodeLinkInput.value = result.filePath;
    scheduleNodePropsCommit();
    showToast('已设置本地文件链接');
    return;
  }
  const result = await mindApi.linkListDocs(getDocDir());
  if (!result.ok) throw new Error(result.error || '读取目录失败');
  if (!result.docs.length) {
    showToast('绑定目录内还没有 .md 文档，可先用「新建同名文档」创建');
    return;
  }
  const options = result.docs.map((item) => item.relPath);
  const choice = await askChoice('选择目录内的文档', `目录：${getDocDir()}`, options);
  if (!choice) return;
  nodeLinkInput.value = choice;
  scheduleNodePropsCommit();
  showToast('已设置目录内文档链接');
}

async function createNodeDoc() {
  if (!window.mindApi || !vault.path) {
    showToast('请先选择仓库');
    return;
  }
  if (!getDocDir()) {
    showToast('请先为当前导图绑定文档目录');
    return;
  }
  const node = doc.nodes[selectedId];
  if (!node) {
    showToast('请先选择一个节点');
    return;
  }
  const name = String(node.text || '').replace(/\s+/g, ' ').trim() || '未命名节点';
  const result = await mindApi.linkCreateDoc(getDocDir(), name);
  if (!result.ok) throw new Error(result.error || '创建文档失败');
  if (result.tree) vault.tree = result.tree;
  nodeLinkInput.value = result.relPath;
  scheduleNodePropsCommit();
  showToast(result.existed ? `已链接到现有文档：${result.relPath}` : `已新建文档：${result.relPath}`);
}

function clearNodeLink() {
  nodeLinkInput.value = '';
  scheduleNodePropsCommit();
}

function collectOpenable(items, result = []) {
  items.forEach((item) => {
    if (item.type === 'dir') collectOpenable(item.children || [], result);
    else if (item.openable) result.push(item);
  });
  return result;
}

function showWelcome(show) {
  welcomeEl.classList.toggle('hidden', !show);
}

function filterFileTree(items, query) {
  const result = [];
  items.forEach((item) => {
    if (item.type === 'dir') {
      const children = filterFileTree(item.children || [], query);
      if (item.name.toLowerCase().includes(query) || children.length) {
        result.push({ ...item, children });
      }
    } else if (item.name.toLowerCase().includes(query)) {
      result.push(item);
    }
  });
  return result;
}

function renderFileTree() {
  fileTreeEl.textContent = '';
  if (!window.mindApi) return;
  if (!vault.path) {
    vaultPathEl.textContent = '未选择';
    vaultPathEl.title = '';
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = '尚未选择仓库。选择目录后，这里会显示子目录和文件。';
    fileTreeEl.appendChild(empty);
    return;
  }
  vaultPathEl.textContent = pathBase(vault.path);
  vaultPathEl.title = vault.path;
  const source = vault.fileQuery ? filterFileTree(vault.tree, vault.fileQuery) : vault.tree;
  if (!source.length) {
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = vault.fileQuery ? '没有匹配的文件或文件夹。' : '仓库为空。可以新建导图或文件夹。';
    fileTreeEl.appendChild(empty);
    return;
  }

  function renderItems(items, container) {
    items.forEach((item) => {
      item._expanded = vault.fileQuery ? true : vault.expanded.has(item.path);
      const row = document.createElement('div');
      row.className = 'tree-row';
      row.draggable = true;
      row.dataset.path = item.path;
      row.dataset.type = item.type;
      if (samePath(item.path, vault.currentFile)) row.classList.add('active');

      const caret = document.createElement('span');
      caret.className = 'tree-caret';
      caret.textContent = item.type === 'dir' ? (item._expanded ? '⌄' : '›') : '';
      row.appendChild(caret);

      const name = document.createElement('span');
      name.className = 'tree-name';
      name.textContent = item.name;
      name.title = item.path;
      row.appendChild(name);

      if (item.type === 'file' && vault.externalChanged.has(item.path)) {
        const dot = document.createElement('span');
        dot.className = 'tree-external-dot';
        dot.title = '该文件已被外部修改';
        row.appendChild(dot);
      }

      if (item.type === 'file' && !item.openable && item.name.includes('.')) {
        const kind = document.createElement('span');
        kind.className = 'tree-kind';
        kind.textContent = item.name.split('.').pop().toUpperCase();
        row.appendChild(kind);
      }

      const actions = document.createElement('span');
      actions.className = 'tree-actions';
      const renameButton = document.createElement('button');
      renameButton.className = 'tree-action';
      renameButton.textContent = '改';
      renameButton.title = '重命名';
      renameButton.dataset.treeAction = 'rename';
      renameButton.dataset.path = item.path;
      const deleteButton = document.createElement('button');
      deleteButton.className = 'tree-action';
      deleteButton.textContent = '删';
      deleteButton.title = '移到回收站';
      deleteButton.dataset.treeAction = 'delete';
      deleteButton.dataset.path = item.path;
      actions.appendChild(renameButton);
      actions.appendChild(deleteButton);
      row.appendChild(actions);

      row.addEventListener('click', (event) => {
        if (event.target.closest('[data-tree-action]')) return;
        if (item.type === 'dir') {
          if (item._expanded) vault.expanded.delete(item.path);
          else vault.expanded.add(item.path);
          renderFileTree();
        } else if (item.openable) {
          openVaultFile(item.path).catch((error) => showToast(`打开失败：${error.message}`));
        } else {
          showToast('此文件不是 Markdown 导图');
        }
      });

      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        showTreeContextMenu(event, item);
      });

      row.addEventListener('dragstart', (event) => {
        event.dataTransfer.setData('text/plain', item.path);
        event.dataTransfer.effectAllowed = 'move';
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (event) => {
        if (item.type !== 'dir') return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        row.classList.add('drop-target');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
      row.addEventListener('drop', (event) => {
        if (item.type !== 'dir') return;
        event.preventDefault();
        event.stopPropagation();
        row.classList.remove('drop-target');
        const sourcePath = event.dataTransfer.getData('text/plain');
        moveVaultItem(sourcePath, item.path).catch((error) => showToast(`移动失败：${error.message}`));
      });

      container.appendChild(row);

      if (item.type === 'dir' && item._expanded) {
        const children = document.createElement('div');
        children.className = 'tree-children';
        renderItems(item.children || [], children);
        container.appendChild(children);
      }
    });
  }

  renderItems(source, fileTreeEl);
}

async function moveVaultItem(sourcePath, targetDir) {
  if (!sourcePath || !targetDir || !window.mindApi) return;
  const result = await mindApi.vaultMove(sourcePath, targetDir);
  if (!result.ok) throw new Error(result.error || '移动失败');
  vault.expanded.add(targetDir);
  if (vault.currentFile && samePath(vault.currentFile, sourcePath)) {
    vault.currentFile = result.path;
    currentPath = result.path;
    await mindApi.vaultSetLastFile(result.path);
  }
  applyTreeResult(result);
  showToast(`已移动到：${pathBase(targetDir)}`);
}

function applyTreeResult(result) {
  if (!result.ok) throw new Error(result.error || '操作失败');
  vault.tree = result.tree || vault.tree;
  renderFileTree();
}

async function refreshTree() {
  if (!window.mindApi) return;
  applyTreeResult(await mindApi.vaultTree());
}

async function setHiddenDirs(hiddenDirs) {
  const result = await mindApi.vaultSetHiddenDirs(hiddenDirs);
  if (!result.ok) throw new Error(result.error || '设置隐藏目录失败');
  vault.hiddenDirs = result.hiddenDirs || [];
  applyTreeResult(result);
}

async function manageHiddenDirs() {
  if (!window.mindApi) return;
  let current = [...(vault.hiddenDirs || [])];
  if (!current.length) {
    showToast('当前没有隐藏目录');
    return;
  }
  while (current.length) {
    const choice = await askChoice('取消隐藏目录', '选择一个目录恢复显示（点取消可结束）', current, '恢复显示');
    if (!choice) break;
    current = current.filter((item) => item !== choice);
    await setHiddenDirs(current);
    showToast(`已恢复显示：${choice}`);
  }
}

const pendingVaultChanges = new Map();
let vaultChangeTimer = null;

// 本地是否有尚未落盘的改动：面板编辑、节点内编辑、排队中的自动保存、内嵌 md 编辑、已暂停状态
function hasLocalChanges() {
  if (nodePanelDirty || editingId || vault.localDirty) return true;
  if (vault.autoSavePaused) return true;
  if (mdState && mdState.dirty) return true;
  return false;
}

async function reloadFromExternal(filePath) {
  const previousSelected = selectedId;
  await openVaultFile(filePath, { skipPendingSave: true });
  vault.externalChanged.delete(filePath);
  setSyncState('synced');
  if (previousSelected && doc.nodes[previousSelected]) {
    selectedId = previousSelected;
    render();
  }
  showToast('已自动载入外部最新内容');
}

function handleVaultChanged(info) {
  if (!vault.path || !info || !info.path) return;
  pendingVaultChanges.set(info.path, info.type);
  clearTimeout(vaultChangeTimer);
  vaultChangeTimer = setTimeout(async () => {
    const changes = [...pendingVaultChanges.entries()];
    pendingVaultChanges.clear();
    try {
      await refreshTree();
    } catch (error) {
      console.warn('刷新文件树失败：', error);
    }
    const current = vault.currentFile;
    const hit = changes.find(([filePath]) => samePath(filePath, current));
    if (!hit) return;
    const type = hit[1];
    if (type === 'unlink' || type === 'unlinkDir') {
      vault.currentFile = null;
      vault.fileMtime = null;
      currentPath = null;
      setSyncState('synced');
      showToast('当前文件已在外部删除或移动');
      renderFileTree();
      return;
    }
    if (type !== 'change') return;

    // 内嵌 md 编辑器正在编辑该文件时，交给编辑器自己的冲突处理
    if (mdState && samePath(mdState.filePath, current)) return;

    vault.externalChanged.add(current);
    renderFileTree();

    if (!hasLocalChanges()) {
      // 本地干净：自动重载，不打断用户
      setSyncState('external');
      try {
        await reloadFromExternal(current);
      } catch (error) {
        showToast(`自动同步失败：${error.message}`);
      }
      return;
    }

    // 本地有改动：暂停自动保存，给用户二选一
    clearTimeout(fileSaveTimer);
    fileSaveTimer = null;
    vault.autoSavePaused = true;
    setSyncState('conflict');
    const choice = await askChoice(
      '检测到外部修改',
      `「${pathBase(current)}」已被 AI 或其他程序修改，而你也有未保存的改动。\n\n请选择如何处理：`,
      ['载入外部最新版本（丢弃本地改动）', '用本地版本覆盖外部文件'],
      '选择'
    );
    if (!choice) {
      showToast('已保留当前状态，自动保存仍暂停，可稍后手动保存');
      return;
    }
    try {
      if (choice.startsWith('载入外部')) {
        await reloadFromExternal(current);
      } else {
        await saveCurrentFile({ manual: true, force: true });
        vault.externalChanged.delete(current);
        renderFileTree();
        showToast('已用本地版本覆盖外部文件');
      }
    } catch (error) {
      showToast(`处理冲突失败：${error.message}`);
    }
  }, 350);
}

async function openVaultFile(filePath, options = {}) {
  if (!window.mindApi) return;
  const sourceDoc = doc;
  const sourceFile = vault.currentFile;
  if (options.linkedMap && !sourceFile && (history.length || editingId || nodePanelDirty)) {
    const proceed = await askConfirm('当前导图未绑定仓库文件，切换后可能丢失修改。确定继续吗？');
    if (!proceed) return;
  }
  // 切换文件前先提交正在进行的行内编辑 / 属性面板编辑，再落盘旧文件，
  // 避免自动保存写到新文件上。外部重载时跳过：磁盘是权威版本。
  if (!options.skipPendingSave && vault.currentFile) {
    if (editingId && finishEdit) finishEdit(true);
    if (nodePanelDirty) commitNodeProps();
    if (nodePanelDirty) throw new Error('请先修正节点属性');
    if (fileSaveTimer) {
      clearTimeout(fileSaveTimer);
      fileSaveTimer = null;
    }
    if (!await saveCurrentFile()) throw new Error('当前导图尚未保存，请先处理保存冲突');
  }
  const result = await mindApi.vaultRead(filePath);
  if (!result.ok) throw new Error(result.error || '读取失败');
  if (doc !== sourceDoc || vault.currentFile !== sourceFile) return;
  if (!options.skipPendingSave && sourceFile && hasLocalChanges()) {
    throw new Error('当前导图有新的改动，请保存后重试');
  }
  // 仓库读取会校验路径，文件也可能在识别与打开之间被外部程序替换。
  if (options.linkedMap && !window.MindFormat.isMindMap(result.content)) {
    throw new Error('链接目标已更改，请重新打开');
  }
  let parsed;
  if (isJsonFile(filePath)) {
    parsed = JSON.parse(result.content);
    validateDocument(parsed);
  } else {
    parsed = window.MindFormat.parse(result.content, pathBase(filePath));
    if (!parsed) throw new Error('不是有效的 Markdown 导图');
  }
  clearTimeout(fileSaveTimer);
  fileSaveTimer = null;
  lastPointerNodeId = null;
  lastPointerNodeTime = 0;
  pinnedTooltipNodeId = null;
  hideNodeTooltip(true);
  doc = parsed;
  ensureSettings();
  selectedId = doc.rootId;
  currentPath = filePath;
  if (options.linkedMap) expandParentDirs(filePath);
  vault.currentFile = filePath;
  vault.fileMtime = result.mtimeMs || null;
  vault.autoSavePaused = false;
  vault.localDirty = false;
  vault.externalChanged.delete(filePath);
  setSyncState('synced');
  history = [];
  future = [];
  autoArrange = true;
  searchQuery = '';
  searchInput.value = '';
  showWelcome(false);
  layout();
  render();
  vault.lastSavedContent = currentFileContent();
  vault.localDirty = false;
  fitToView();
  await mindApi.vaultSetLastFile(filePath);
  renderFileTree();
  showToast(`已打开：${pathBase(filePath)}`);
}

async function pickVault() {
  if (!window.mindApi) return;
  const result = await mindApi.vaultPick();
  if (result.canceled) return;
  if (!result.ok) throw new Error(result.error || '选择仓库失败');
  vault.path = result.path;
  vault.tree = result.tree || [];
  vault.currentFile = null;
  vault.fileMtime = null;
  vault.autoSavePaused = false;
  vault.fileQuery = '';
  const cfg = await mindApi.vaultGet();
  vault.hiddenDirs = Array.isArray(cfg.config && cfg.config.hiddenDirs) ? cfg.config.hiddenDirs : [];
  vault.imageDir = String((cfg.config && cfg.config.imageDir) || '');
  vault.expanded.clear();
  fileSearchInput.value = '';
  renderFileTree();
  showWelcome(false);
  const count = collectOpenable(vault.tree).length;
  showToast(count
    ? `已选择仓库：${pathBase(vault.path)}，点击文件树中的文件即可打开`
    : `已选择仓库：${pathBase(vault.path)}，可新建导图或导入当前导图`);
}

// 新建文件的默认位置：优先当前打开的 md 文档所在目录，其次当前导图文件所在目录，
// 都没有时回退到仓库根目录。
function currentFileParentDir() {
  if (mdState && mdState.filePath) return parentDir(mdState.filePath);
  if (vault.currentFile) return parentDir(vault.currentFile);
  return vault.path;
}

async function createVaultFile(parentPath = currentFileParentDir()) {
  if (!window.mindApi || !vault.path) {
    showToast('请先选择仓库');
    return;
  }
  const rawName = await askText('新导图文件名（.md 可省略）', '新导图.md');
  if (!rawName) return;
  const name = /\.md$/i.test(rawName) ? rawName : `${rawName}.md`;
  const created = await mindApi.vaultCreate(parentPath || vault.path, name, 'file');
  if (!created.ok) throw new Error(created.error || '新建失败');
  const template = window.MindFormat.serialize({
    version: 1,
    title: name.replace(/\.md$/i, ''),
    rootId: 'root',
    settings: { layoutMode: 'bidirectional', linkStyle: 'curved' },
    nodes: {
      root: { id: 'root', text: '中心主题', parentId: null, children: [], color: 'white', collapsed: false, x: 0, y: 0, side: 'root' }
    }
  });
  const written = await mindApi.vaultWrite(created.path, template);
  if (!written.ok) throw new Error(written.error || '写入失败');
  vault.tree = created.tree || vault.tree;
  // 展开新文件所在的各级目录，保证在折叠的目录里也能看到它
  expandParentDirs(created.path);
  renderFileTree();
  await openVaultFile(created.path);
}

// 展开某文件路径在仓库内的所有祖先目录（expanded 存目录绝对路径）
function expandParentDirs(filePath) {
  if (!vault.path || !filePath) return;
  const root = String(vault.path).replace(/\\/g, '/').replace(/\/+$/, '');
  const full = String(filePath).replace(/\\/g, '/');
  let dir = parentDir(full);
  while (dir && (dir === root || dir.startsWith(`${root}/`))) {
    vault.expanded.add(dir);
    if (dir === root) break;
    dir = parentDir(dir);
  }
}

async function createVaultFolder(parentPath = vault.path) {
  if (!window.mindApi || !vault.path) {
    showToast('请先选择仓库');
    return;
  }
  const name = await askText('新文件夹名称', '新文件夹');
  if (!name) return;
  applyTreeResult(await mindApi.vaultCreate(parentPath || vault.path, name, 'dir'));
  showToast(`已创建文件夹：${name}`);
}

async function renameVaultItem(itemPath) {
  const currentName = pathBase(itemPath);
  const name = await askText('新名称', currentName);
  if (!name || name === currentName) return;
  const result = await mindApi.vaultRename(itemPath, name);
  if (!result.ok) throw new Error(result.error || '重命名失败');
  if (vault.currentFile === itemPath) {
    vault.currentFile = result.path;
    currentPath = result.path;
    await mindApi.vaultSetLastFile(result.path);
  }
  applyTreeResult(result);
  showToast('已重命名');
}

async function deleteVaultItem(itemPath) {
  if (!await askConfirm(`确定把「${pathBase(itemPath)}」移到回收站吗？`)) return;
  const result = await mindApi.vaultDelete(itemPath);
  if (!result.ok) throw new Error(result.error || '删除失败');
  if (vault.currentFile === itemPath) {
    vault.currentFile = null;
    vault.fileMtime = null;
    vault.autoSavePaused = false;
    currentPath = null;
    showWelcome(false);
  }
  applyTreeResult(result);
  showToast('已移到回收站');
}

function currentFileContent() {
  return isJsonFile(vault.currentFile) ? JSON.stringify(doc, null, 2) : window.MindFormat.serialize(doc);
}

async function saveCurrentFile(options = {}) {
  if (!vault.currentFile || !window.mindApi) return false;
  if (vault.autoSavePaused && !options.manual) return false;
  const filePath = vault.currentFile;
  const content = currentFileContent();
  // 与上次落盘内容一致时无需写盘，避免无谓更新 mtime 干扰外部同步检测
  if (!options.manual && !options.force && content === vault.lastSavedContent) {
    vault.localDirty = false;
    return true;
  }
  if (vault.fileMtime !== null && !options.force) {
    const stat = await mindApi.vaultStat(filePath);
    if (vault.currentFile !== filePath) return false;
    if (stat.ok && stat.mtimeMs !== vault.fileMtime) {
      const overwrite = await askConfirm(
        `「${pathBase(vault.currentFile)}」已在外部被修改。\n\n确定要用当前编辑内容覆盖磁盘文件吗？\n取消则保留磁盘版本，并暂停自动保存。`
      );
      if (!overwrite) {
        vault.autoSavePaused = true;
        showToast('已保留磁盘版本，自动保存已暂停');
        return false;
      }
    }
  }
  if (vault.currentFile !== filePath) return false;
  const result = await mindApi.vaultWrite(filePath, content);
  if (!result.ok) throw new Error(result.error || '保存失败');
  if (vault.currentFile !== filePath) return false;
  vault.fileMtime = result.mtimeMs || null;
  vault.autoSavePaused = false;
  vault.localDirty = content !== currentFileContent();
  vault.lastSavedContent = content;
  setSyncState('synced');
  return true;
}

function queueFileSave() {
  if (!vault.currentFile || vault.autoSavePaused) return;
  clearTimeout(fileSaveTimer);
  fileSaveTimer = setTimeout(() => {
    fileSaveTimer = null;
    saveCurrentFile().catch((error) => showToast(`自动保存失败：${error.message}`));
  }, 700);
}

async function importCurrentToVault() {
  if (!window.mindApi || !vault.path) {
    showToast('请先选择仓库');
    return;
  }
  const rawName = await askText('导入文件名（.md 可省略）', `${doc.title || '思维导图'}.md`);
  if (!rawName) return;
  const name = /\.md$/i.test(rawName) ? rawName : `${rawName}.md`;
  const created = await mindApi.vaultCreate(vault.path, name, 'file');
  if (!created.ok) throw new Error(created.error || '导入失败');
  const written = await mindApi.vaultWrite(created.path, window.MindFormat.serialize(doc));
  if (!written.ok) throw new Error(written.error || '写入失败');
  vault.tree = created.tree || vault.tree;
  await openVaultFile(created.path);
  showToast(`已导入：${name}`);
}

async function initVault() {
  if (!window.mindApi) return;
  const result = await mindApi.vaultGet();
  if (!result.ok) return;
  if (!result.valid) {
    renderFileTree();
    showWelcome(true);
    return;
  }
  vault.path = result.config.vaultPath;
  vault.tree = result.tree || [];
  vault.hiddenDirs = Array.isArray(result.config.hiddenDirs) ? result.config.hiddenDirs : [];
  vault.imageDir = String(result.config.imageDir || '');
  renderFileTree();
  showWelcome(false);
  const lastFile = result.config.lastFile;
  if (lastFile) {
    try {
      await openVaultFile(lastFile);
      return;
    } catch (error) {
      console.warn('打开上次文件失败：', error);
    }
  }
  showToast('仓库已就绪，点击文件树中的文件打开导图');
}

function getBounds() {
  const visible = Object.values(doc.nodes).filter((node) => isVisible(node.id));
  if (!visible.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  visible.forEach((node) => {
    const metrics = nodeMetrics(node);
    minX = Math.min(minX, node.x - metrics.width / 2);
    maxX = Math.max(maxX, node.x + metrics.width / 2);
    minY = Math.min(minY, node.y - metrics.height / 2);
    maxY = Math.max(maxY, node.y + metrics.height / 2);
  });

  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function fitToView() {
  const bounds = getBounds();
  if (!bounds) return;
  const rect = stage.getBoundingClientRect();
  const scale = clamp(Math.min((rect.width - 140) / bounds.width, (rect.height - 140) / bounds.height), 0.3, 1.4);
  viewport.scale = scale;
  viewport.x = rect.width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  viewport.y = rect.height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;
  applyViewport();
}

function centerNode(id) {
  const node = doc.nodes[id];
  if (!node) return;
  const rect = stage.getBoundingClientRect();
  viewport.x = rect.width / 2 - node.x * viewport.scale;
  viewport.y = rect.height / 2 - node.y * viewport.scale;
  applyViewport();
}

function zoomAtPoint(mx, my, factor) {
  const oldScale = viewport.scale;
  const nextScale = clamp(oldScale * factor, 0.25, 2.5);
  const ratio = nextScale / oldScale;
  viewport.x = mx - (mx - viewport.x) * ratio;
  viewport.y = my - (my - viewport.y) * ratio;
  viewport.scale = nextScale;
  applyViewport();
}

function zoomAtCenter(factor) {
  const rect = stage.getBoundingClientRect();
  zoomAtPoint(rect.width / 2, rect.height / 2, factor);
}

function startEdit(id) {
  if (editingId || !doc.nodes[id]) return;
  editingId = id;
  editBefore = snapshot();
  render();

  const editor = nodesLayer.querySelector('.node-inline-editor');
  if (!editor) {
    editingId = null;
    editBefore = null;
    render();
    return;
  }

  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  let finished = false;
  const finish = (commit) => {
    if (finished) return;
    finished = true;
    const value = (editor.innerText || editor.textContent || '').replace(/\n+$/, '').trim() || '未命名';
    const original = doc.nodes[id] ? doc.nodes[id].text : '';
    editingId = null;
    finishEdit = null;
    if (commit && value !== original && doc.nodes[id]) {
      doc.nodes[id].text = value;
      history.push(editBefore);
      if (history.length > 100) history.shift();
      future = [];
      if (autoArrange) layout();
    }
    editBefore = null;
    render();
  };

  finishEdit = finish;
  editor.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  });
  editor.addEventListener('blur', () => finish(true));
}

function addChild(parentId = selectedId) {
  const parent = doc.nodes[parentId];
  if (!parent) return;
  const id = nextId();
  const node = createNode(id, '新节点', parentId, 'white');
  const isRoot = parentId === doc.rootId;
  const side = isRoot
    ? (parent.children.length % 2 === 0 ? 'left' : 'right')
    : ((parent.side === 'left' || parent.side === -1) ? 'left' : 'right');
  node.side = side;

  const parentMetrics = nodeMetrics(parent);
  const nodeMetricsValue = nodeMetrics(node);
  const direction = side === 'left' ? -1 : 1;
  node.x = parent.x + direction * (parentMetrics.width / 2 + H_GAP + nodeMetricsValue.width / 2);
  node.y = parent.y + (parent.children.length ? 36 : 0);

  mutate(() => {
    parent.children.push(id);
    doc.nodes[id] = node;
    selectedId = id;
    if (autoArrange) layout();
  });
  startEdit(id);
}

function addSibling() {
  if (!selectedId || selectedId === doc.rootId) {
    showToast('中心主题没有同级节点');
    return;
  }
  const node = doc.nodes[selectedId];
  const parent = doc.nodes[node.parentId];
  if (!parent) return;

  const id = nextId();
  const sibling = createNode(id, '新节点', parent.id, 'white');
  sibling.side = node.side;

  mutate(() => {
    const index = parent.children.indexOf(selectedId);
    parent.children.splice(index + 1, 0, id);
    doc.nodes[id] = sibling;
    selectedId = id;
    if (autoArrange) layout();
  });
  startEdit(id);
}

function collectSubtree(id) {
  const result = [];
  const visit = (currentId) => {
    const node = doc.nodes[currentId];
    if (!node) return;
    result.push(currentId);
    node.children.forEach(visit);
  };
  visit(id);
  return result;
}

function deleteSelected() {
  const id = selectedId;
  if (!id) return;
  if (id === doc.rootId) {
    showToast('不能删除中心主题');
    return;
  }
  const node = doc.nodes[id];
  const parent = doc.nodes[node.parentId];
  if (!parent) return;

  mutate(() => {
    parent.children = parent.children.filter((childId) => childId !== id);
    collectSubtree(id).forEach((childId) => delete doc.nodes[childId]);
    selectedId = parent.id;
  });
  showToast('已删除节点及其子节点');
}

function applyColor(color) {
  if (!selectedId || !doc.nodes[selectedId]) return;
  if (doc.nodes[selectedId].color === color) return;
  mutate(() => {
    doc.nodes[selectedId].color = color;
  });
}

function moveSelected(dx, dy) {
  if (!selectedId || !doc.nodes[selectedId]) return;
  mutate(() => {
    const node = doc.nodes[selectedId];
    node.x += dx;
    node.y += dy;
    autoArrange = false;
  });
}

function hideContextMenu() {
  contextMenuEl.classList.add('hidden');
}

function showContextMenu(event, id) {
  selectedId = id;
  render();
  contextMenuEl.classList.remove('hidden');
  const stageRect = document.getElementById('stage').getBoundingClientRect();
  const x = Math.min(event.clientX - stageRect.left, stageRect.width - contextMenuEl.offsetWidth - 8);
  const y = Math.min(event.clientY - stageRect.top, stageRect.height - contextMenuEl.offsetHeight - 8);
  contextMenuEl.style.left = `${Math.max(4, x)}px`;
  contextMenuEl.style.top = `${Math.max(4, y)}px`;
}

function handlePointerDown(event) {
  if (event.button === 2) return;
  const previousNodeId = lastPointerNodeId;
  const previousNodeTime = lastPointerNodeTime;
  hideContextMenu();
  hideNodeTooltip();
  lastPointerNodeId = null;
  lastPointerNodeTime = 0;

  if (event.target.closest('.node-inline-editor')) return;
  if (editingId && finishEdit) finishEdit(true);

  const linkBadge = event.target.closest('[data-action="node-link"]');
  if (linkBadge) {
    event.preventDefault();
    event.stopPropagation();
    selectedId = linkBadge.dataset.id;
    render();
    openNodeLink();
    return;
  }

  const toggleElement = event.target.closest('[data-action="toggle"]');
  if (toggleElement) {
    event.preventDefault();
    event.stopPropagation();
    const id = toggleElement.dataset.id;
    mutate(() => {
      const node = doc.nodes[id];
      if (!node) return false;
      node.collapsed = !node.collapsed;
      if (autoArrange) layout();
    });
    return;
  }

  const nodeElement = event.target.closest('.mind-node');
  if (nodeElement && !spacePressed) {
    const id = nodeElement.dataset.id;
    const now = Date.now();
    const isDoubleClick = previousNodeId === id && now - previousNodeTime < 450;
    selectedId = id;
    lastPointerNodeId = id;
    lastPointerNodeTime = now;
    render();
    if (isDoubleClick) {
      event.preventDefault();
      event.stopPropagation();
      if (doc.nodes[id] && doc.nodes[id].link) openNodeLink({ preview: true });
      else startEdit(id);
      return;
    }
    const node = doc.nodes[id];
    drag = {
      type: 'node',
      id,
      startX: event.clientX,
      startY: event.clientY,
      originX: node.x,
      originY: node.y,
      before: snapshot(),
      moved: false,
      pointerId: event.pointerId
    };
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }

  drag = {
    type: 'pan',
    startX: event.clientX,
    startY: event.clientY,
    originX: viewport.x,
    originY: viewport.y,
    pointerId: event.pointerId
  };
  stage.classList.add('panning');
  svg.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function handlePointerMove(event) {
  if (!drag) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;

  if (drag.type === 'pan') {
    viewport.x = drag.originX + dx;
    viewport.y = drag.originY + dy;
    applyViewport();
    return;
  }

  if (drag.type === 'node') {
    const node = doc.nodes[drag.id];
    if (!node) return;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    node.x = drag.originX + dx / viewport.scale;
    node.y = drag.originY + dy / viewport.scale;
    render();
  }
}

function handlePointerUp(event) {
  if (!drag) return;
  if (drag.type === 'node' && drag.moved) {
    history.push(drag.before);
    if (history.length > 100) history.shift();
    future = [];
    if (autoArrange) {
      autoArrange = false;
      showToast('已切换为手动排列，点击“自动布局”可重新排列');
    }
  }
  drag = null;
  stage.classList.remove('panning');
  try {
    svg.releasePointerCapture(event.pointerId);
  } catch (error) {
    // pointer capture may already be released
  }
  render();
}

function isTypingTarget(element) {
  if (!element) return false;
  return element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable;
}

function handleKeyDown(event) {
  if (mdState) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMarkdownViewer();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveMarkdownFile().catch((error) => showToast(`保存失败：${error.message}`));
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
      event.preventDefault();
      const next = mdState.mode === 'edit' ? 'preview' : 'edit';
      setMdMode(next);
      if (next === 'edit') mdEditorEl.focus();
      return;
    }
  }
  if (isTypingTarget(event.target)) return;

  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;

  if (key === ' ' && !modifier) {
    spacePressed = true;
    stage.classList.add('panning');
    event.preventDefault();
    return;
  }

  if (modifier) {
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      undo();
      return;
    }
    if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault();
      redo();
      return;
    }
    if (window.mindApi) return;

    switch (key) {
      case 'n': event.preventDefault(); newDoc(); break;
      case 'o': event.preventDefault(); openJson(); break;
      case 's': event.preventDefault(); saveJson(event.shiftKey); break;
      case 'e': event.preventDefault(); exportSvg(); break;
      default: break;
    }
    return;
  }

  switch (event.key) {
    case 'Tab':
      event.preventDefault();
      addChild();
      break;
    case 'Enter':
      event.preventDefault();
      addSibling();
      break;
    case 'F2':
    case 'f2':
      event.preventDefault();
      if (selectedId) startEdit(selectedId);
      break;
    case 'Delete':
    case 'Backspace':
      event.preventDefault();
      deleteSelected();
      break;
    case 'Escape':
      helpPanel.classList.add('hidden');
      break;
    case 'ArrowUp':
      event.preventDefault();
      moveSelected(0, event.shiftKey ? -40 : -10);
      break;
    case 'ArrowDown':
      event.preventDefault();
      moveSelected(0, event.shiftKey ? 40 : 10);
      break;
    case 'ArrowLeft':
      event.preventDefault();
      moveSelected(event.shiftKey ? -40 : -10, 0);
      break;
    case 'ArrowRight':
      event.preventDefault();
      moveSelected(event.shiftKey ? 40 : 10, 0);
      break;
    case '+':
    case '=':
      event.preventDefault();
      zoomAtCenter(1.15);
      break;
    case '-':
      event.preventDefault();
      zoomAtCenter(1 / 1.15);
      break;
    case '0':
      event.preventDefault();
      fitToView();
      break;
    default:
      break;
  }
}

function handleKeyUp(event) {
  if (event.key === ' ') {
    spacePressed = false;
    if (!drag || drag.type !== 'pan') stage.classList.remove('panning');
  }
}

function safeFileName(name) {
  return String(name || 'mind-map').replace(/[\\/:*?"<>|]/g, '_').trim() || 'mind-map';
}

function pathBase(filePath) {
  return String(filePath || '').split(/[\\/]/).pop() || '文件';
}

function isJsonFile(filePath) {
  return /\.json$/i.test(String(filePath || ''));
}

function samePath(a, b) {
  const normalize = (value) => String(value || '').replace(/\\/g, '/').toLowerCase();
  return normalize(a) === normalize(b);
}

function parentDir(filePath) {
  const parts = String(filePath || '').replace(/\\/g, '/').split('/');
  parts.pop();
  return parts.join('/') || '/';
}

function downloadBlob(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveJson(forceSaveAs = false) {
  if (vault.currentFile && !forceSaveAs) {
    const saved = await saveCurrentFile({ manual: true });
    if (saved) showToast(isJsonFile(vault.currentFile) ? '已保存 JSON 文件' : '已保存 Markdown 文件');
    return;
  }
  const content = JSON.stringify(doc, null, 2);
  const defaultName = `${safeFileName(doc.title)}.json`;

  if (!window.mindApi) {
    downloadBlob(content, defaultName, 'application/json;charset=utf-8');
    showToast('已下载 JSON 文件');
    return;
  }

  if (currentPath && !forceSaveAs) {
    const result = await window.mindApi.writeText({ filePath: currentPath, content });
    if (!result.ok) throw new Error(result.error || '写入失败');
    showToast('已保存');
    return;
  }

  const result = await window.mindApi.saveJson({ defaultName, content });
  if (result.canceled) return;
  if (!result.ok) throw new Error(result.error || '保存失败');
  currentPath = result.filePath;
  showToast(`已保存：${pathBase(currentPath)}`);
}

function validateDocument(data) {
  if (!data || typeof data !== 'object' || !data.nodes || !data.nodes[data.rootId]) {
    throw new Error('不是有效的思维导图文件');
  }
}

function loadDocument(content, filePath) {
  const parsed = JSON.parse(content);
  validateDocument(parsed);
  doc = parsed;
  ensureSettings();
  currentPath = filePath || null;
  vault.currentFile = null;
  selectedId = doc.rootId;
  history = [];
  future = [];
  autoArrange = true;
  searchQuery = '';
  searchInput.value = '';
  layout();
  render();
  fitToView();
  showToast(`已打开：${pathBase(filePath || '思维导图')}`);
}

async function openJson() {
  if (!window.mindApi) {
    fileInput.click();
    return;
  }
  const result = await window.mindApi.openJson();
  if (result.canceled) return;
  if (!result.ok) throw new Error(result.error || '打开失败');
  loadDocument(result.content, result.filePath);
}

function buildSvgExport() {
  const bounds = getBounds();
  if (!bounds) throw new Error('当前没有可导出的节点');
  const padding = 64;
  const width = Math.ceil(bounds.width + padding * 2);
  const height = Math.ceil(bounds.height + padding * 2);

  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', `${bounds.minX - padding} ${bounds.minY - padding} ${width} ${height}`);

  const clonedViewport = clone.querySelector('#viewport');
  if (clonedViewport) clonedViewport.setAttribute('transform', 'translate(0 0) scale(1)');

  // 导出为静态图：移除只属于编辑界面的元素
  clone.querySelectorAll('#grid-rect').forEach((el) => el.remove());
  clone.querySelectorAll('#grid-pattern').forEach((el) => el.remove());
  clone.querySelectorAll('.node-toggle').forEach((el) => el.remove());
  clone.querySelectorAll('.node-badge').forEach((el) => el.remove());
  clone.querySelectorAll('.node-inline-editor').forEach((el) => el.remove());

  // 独立 SVG 查看器对 <tspan dy> 的相对定位支持不一致：
  // 轻则文字偏移到节点边框外，重则完全不渲染（看起来像文字消失）。
  // 把每个 tspan 的 dy 累加换算为绝对 y，任何渲染器都能正确定位。
  clone.querySelectorAll('.mind-node text').forEach((textEl) => {
    const baseY = Number.parseFloat(textEl.getAttribute('y')) || 0;
    let offset = 0;
    textEl.querySelectorAll('tspan').forEach((tspan) => {
      offset += Number.parseFloat(tspan.getAttribute('dy')) || 0;
      tspan.setAttribute('y', String(baseY + offset));
      tspan.removeAttribute('dy');
    });
  });

  // 还原选中/搜索高亮描边与变暗，保留节点自身配色
  clone.querySelectorAll('.mind-node').forEach((group) => {
    const node = doc.nodes[group.dataset.id];
    const rect = group.querySelector('rect');
    if (rect && node) {
      const palette = paletteOf(node);
      rect.setAttribute('stroke', palette.stroke);
      rect.setAttribute('stroke-width', '1.2');
    }
    group.removeAttribute('opacity');
  });
  clone.querySelectorAll('#links-layer path, #links-layer circle').forEach((el) => el.removeAttribute('opacity'));

  const background = svgEl('rect', {
    x: bounds.minX - padding,
    y: bounds.minY - padding,
    width,
    height,
    fill: '#ffffff'
  });
  clone.insertBefore(background, clonedViewport || clone.firstChild);

  return new XMLSerializer().serializeToString(clone);
}

async function exportSvg() {
  const content = buildSvgExport();
  const defaultName = `${safeFileName(doc.title)}.svg`;
  if (!window.mindApi) {
    downloadBlob(content, defaultName, 'image/svg+xml;charset=utf-8');
    showToast('已下载 SVG 文件');
    return;
  }
  const result = await window.mindApi.exportSvg({ defaultName, content });
  if (result.canceled) return;
  if (!result.ok) throw new Error(result.error || '导出失败');
  showToast(`已导出：${pathBase(result.filePath)}`);
}

async function newDoc() {
  if (Object.keys(doc.nodes).length > 1 && !await askConfirm('新建将清空当前导图，确定继续吗？')) return;
  const root = createNode('root', '中心主题', null, 'blue');
  root.side = 'root';
  doc = {
    version: 1,
    title: '中心主题',
    rootId: 'root',
    settings: { layoutMode: 'bidirectional', linkStyle: 'curved' },
    nodes: { root }
  };
  currentPath = null;
  vault.currentFile = null;
  showWelcome(false);
  selectedId = 'root';
  history = [];
  future = [];
  autoArrange = true;
  searchQuery = '';
  searchInput.value = '';
  layout();
  render();
  fitToView();
  showToast('已新建空白导图');
}

function buildAiPrompt() {
  const filePath = currentPath || vault.currentFile || '';
  const docDir = getDocDir();
  const lines = [
    '你在协助编辑一份 MindMaster 思维导图 Markdown 文件。请严格按下面的格式操作，改动后保存文件。',
    '',
    '【当前文件】',
    filePath ? `绝对路径：${filePath}` : '（当前没有打开仓库内的导图，以下为通用格式说明）',
    ''
  ];
  if (docDir && vault.path) {
    lines.push('【文档目录约束】');
    lines.push(`本导图已绑定文档目录：${docDir}`);
    lines.push(`该目录绝对路径：${vault.path.replace(/[\\/]+$/, '')}/${docDir.split('/').filter(Boolean).join('/')}`);
    lines.push('节点的 links 若指向本地 .md 文档，必须来自该目录（用相对仓库根的路径），网址不受此限制。');
    lines.push('若需要新建节点文档，请在该目录内新建与节点同名的 .md 文件。');
    lines.push('');
  }
  lines.push(
    '【文件格式】文件 = YAML frontmatter（--- 包围）+ 2 空格缩进的 "- " 列表大纲。',
    'frontmatter 字段：',
    '- mindmaster: 1（固定）',
    '- title：导图标题',
    '- docDir：绑定的文档目录（相对仓库根，可省略）',
    '- layoutMode：bidirectional 或 single',
    '- linkStyle：curved 或 orthogonal',
    '- colors、collapsed、links、notes：均是「节点路径 → 值」的映射；节点路径用 " / " 连接，例如 "根 / 子 / 孙"',
    '  - colors：颜色值 white / yellow / blue / green / pink',
    '  - collapsed：折叠节点列表，每项写成 "  - 节点路径"',
    '  - links：网址或相对仓库根的文档路径',
    '  - notes：备注文本，多行用 "节点路径: |" 块写法',
    '',
    '【节点规则】',
    '- 正文每个 "- " 行是一个节点，缩进 2 空格表示下一级子节点；节点文字换行用缩进续行',
    '- 节点文字必须唯一，重复的文字会让属性映射无法定位',
    '- 增删节点 = 增删对应列表行；改颜色/链接/备注/折叠 = 改 frontmatter 里对应映射项',
    '- 节点文字中含冒号或特殊字符时，frontmatter 的键要用双引号包裹',
    '',
    '【操作要求】',
    '- 先读取上述文件，再按需求修改并保存；只改必要部分，保留未提及的字段',
    '- 不要改动 mindmaster 字段；不要遗漏 --- 分隔符'
  );
  return lines.join('\n');
}

async function copyAiPrompt() {
  const text = buildAiPrompt();
  const result = await mindApi.copyText(text);
  if (!result.ok) throw new Error(result.error || '复制失败');
  const filePath = currentPath || vault.currentFile;
  showToast(filePath ? `已复制提示词（含路径：${pathBase(filePath)}）` : '已复制通用格式提示词（请先打开仓库内导图以附带路径）');
}

async function handleCommand(command) {
  try {
    switch (command) {
      case 'new': newDoc(); break;
      case 'open': await openJson(); break;
      case 'save': await saveJson(false); break;
      case 'saveAs': await saveJson(true); break;
      case 'toggleVaultMenu': vaultMenuEl.classList.toggle('hidden'); break;
      case 'pickVault': vaultMenuEl.classList.add('hidden'); await pickVault(); break;
      case 'newVaultFile': await createVaultFile(); break;
      case 'newVaultFolder': await createVaultFolder(); break;
      case 'refreshTree': vaultMenuEl.classList.add('hidden'); await refreshTree(); break;
      case 'importCurrent': vaultMenuEl.classList.add('hidden'); await importCurrentToVault(); break;
      case 'continueLocal': showWelcome(false); break;
      case 'exportSvg': await exportSvg(); break;
      case 'copyAiPrompt': await copyAiPrompt(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'addChild': addChild(); break;
      case 'addSibling': addSibling(); break;
      case 'delete': deleteSelected(); break;
      case 'edit': if (selectedId) startEdit(selectedId); break;
      case 'nodeInfo': toggleNodePanel(); break;
      case 'closeNodePanel': toggleNodePanel(false); break;
      case 'openNodeLink': await openNodeLink(); break;
      case 'closeMdViewer': await closeMarkdownViewer(); break;
      case 'saveMdFile': await saveMarkdownFile({ force: true }); break;
      case 'toggleMdMode': setMdMode(mdState && mdState.mode === 'edit' ? 'preview' : 'edit'); break;
      case 'openMdExternal':
        if (mdState) {
          const external = await mindApi.openLink(mdState.filePath);
          if (!external.ok) showToast(`打开失败：${external.error || '未知错误'}`);
        }
        break;
      case 'pickNodeLink': await pickNodeLink(); break;
      case 'clearNodeLink': clearNodeLink(); break;
      case 'manageHiddenDirs': vaultMenuEl.classList.add('hidden'); await manageHiddenDirs(); break;
      case 'setImageDir': {
        vaultMenuEl.classList.add('hidden');
        const picked = await mindApi.pickImageDir();
        if (!picked || picked.canceled) return;
        if (!picked.ok) throw new Error(picked.error || '选择目录失败');
        const saved = await mindApi.setImageDir(picked.relPath);
        if (!saved.ok) throw new Error(saved.error || '保存设置失败');
        vault.imageDir = saved.imageDir || '';
        showToast(saved.imageDir ? `图片目录已设为：${saved.imageDir}` : '已清除图片目录设置');
        break;
      }
      case 'createNodeDoc': await createNodeDoc(); break;
      case 'layout':
        mutate(() => {
          layout();
        });
        autoArrange = true;
        render();
        showToast('已自动布局');
        break;
      case 'fit': fitToView(); break;
      case 'zoomIn': zoomAtCenter(1.15); break;
      case 'zoomOut': zoomAtCenter(1 / 1.15); break;
      case 'zoomReset': viewport.scale = 1; applyViewport(); break;
      case 'toggleSidebar': {
        const before = stage.getBoundingClientRect();
        sidebar.classList.toggle('hidden');
        requestAnimationFrame(() => {
          const after = stage.getBoundingClientRect();
          // 侧栏折叠只改变画布尺寸：保留缩放，平移半个尺寸差让内容继续居中
          viewport.x += (after.width - before.width) / 2;
          viewport.y += (after.height - before.height) / 2;
          applyViewport();
          refreshNodeTooltip();
        });
        break;
      }
      case 'help': helpPanel.classList.toggle('hidden'); break;
      case 'closeHelp': helpPanel.classList.add('hidden'); break;
      case 'windowMinimize': await mindApi.minimizeWindow(); break;
      case 'windowMaximize': await mindApi.toggleMaximizeWindow(); break;
      case 'windowClose': await mindApi.closeWindow(); break;
      case 'about': showToast('MindMaster 0.1 · 本地优先的思维导图客户端'); break;
      default: break;
    }
  } catch (error) {
    console.error(error);
    showToast(`操作失败：${error.message}`);
  }
}

function applySearch(value) {
  searchQuery = value.trim().toLowerCase();
  render();
  if (!searchQuery) return;
  const match = Object.values(doc.nodes).find(
    (node) => isVisible(node.id) && node.text.toLowerCase().includes(searchQuery)
  );
  if (match) centerNode(match.id);
}

function init() {
  doc = loadAutosave() || createDemoDoc();
  ensureSettings();
  selectedId = doc.rootId;
  layout();
  render();
  fitToView();

  svg.addEventListener('pointerdown', handlePointerDown);
  svg.addEventListener('pointermove', handlePointerMove);
  svg.addEventListener('pointerup', handlePointerUp);
  svg.addEventListener('pointercancel', handlePointerUp);
  svg.addEventListener('pointerover', (event) => {
    if (editingId || drag || mdState) return;
    const nodeElement = event.target.closest('.mind-node');
    if (!nodeElement || (event.relatedTarget && nodeElement.contains(event.relatedTarget))) return;
    const node = doc.nodes[nodeElement.dataset.id];
    if (node && node.note) showNodeTooltip(node, nodeElement);
  });
  svg.addEventListener('pointerout', (event) => {
    const nodeElement = event.target.closest('.mind-node');
    if (!nodeElement || (event.relatedTarget && nodeElement.contains(event.relatedTarget))) return;
    if (nodeTooltipEl.dataset.nodeId !== nodeElement.dataset.id) return;
    scheduleHideNodeTooltip();
  });
  nodeTooltipEl.addEventListener('pointerenter', clearTooltipHideTimer);
  nodeTooltipEl.addEventListener('pointerleave', scheduleHideNodeTooltip);
  nodeTooltipEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command="pinNodeTooltip"]');
    if (!button) return;
    event.stopPropagation();
    toggleNodeTooltipPin();
  });
  // 失焦只收起普通气泡；已钉住的备注要保留，否则点到软件外就会消失
  window.addEventListener('blur', () => hideNodeTooltip());
  window.addEventListener('resize', refreshNodeTooltip);
  svg.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const target = event.target.closest('.mind-node');
    if (target) showContextMenu(event, target.dataset.id);
    else hideContextMenu();
  });
  contextMenuEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command]');
    if (!button) return;
    hideContextMenu();
    handleCommand(button.dataset.command);
  });
  treeContextMenuEl.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-tree-command]');
    if (!button) return;
    const target = treeMenuTarget;
    hideTreeContextMenu();
    if (!target) return;
    try {
      switch (button.dataset.treeCommand) {
        case 'bindDocDir': {
          const result = await mindApi.linkPickDir();
          if (!result || result.canceled) return;
          if (!result.ok) throw new Error(result.error || '选择目录失败');
          await setDocDirForFile(target.path, result.relPath);
          break;
        }
        case 'clearDocDir': await setDocDirForFile(target.path, ''); break;
        case 'docDirInfo': break; // 仅展示绑定路径，不执行动作
        case 'openDocDir': {
          const bound = await readDocDirOfFile(target.path);
          const abs = docDirAbsolute(bound);
          if (!abs) throw new Error('该导图尚未绑定文档目录');
          const opened = await mindApi.openPath(abs);
          if (!opened.ok) throw new Error(opened.error || '打开失败');
          break;
        }
        case 'openFileDir': {
          const opened = await mindApi.openPath(parentDir(target.path));
          if (!opened.ok) throw new Error(opened.error || '打开失败');
          break;
        }
        case 'hideDir': {
          const rel = toVaultRelative(target.path);
          if (!rel) throw new Error('目录不在仓库内');
          await setHiddenDirs([...new Set([...(vault.hiddenDirs || []), rel])]);
          showToast(`已隐藏目录：${rel}`);
          break;
        }
        case 'rename': await renameVaultItem(target.path); break;
        case 'delete': await deleteVaultItem(target.path); break;
        default: break;
      }
    } catch (error) {
      showToast(`操作失败：${error.message}`);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#node-context-menu')) hideContextMenu();
    if (!event.target.closest('#tree-context-menu')) hideTreeContextMenu();
    if (!event.target.closest('#vault-menu') && !event.target.closest('.vault-switcher')) {
      vaultMenuEl.classList.add('hidden');
    }
  }, true);
  svg.addEventListener('wheel', (event) => {
    event.preventDefault();
    hideNodeTooltip();
    const rect = svg.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const factor = Math.exp(-event.deltaY * 0.0012);
    zoomAtPoint(mx, my, factor);
  }, { passive: false });

  document.addEventListener('keydown', handleKeyDown);
  document.addEventListener('keyup', handleKeyUp);

  toolbar.addEventListener('click', (event) => {
    if (editingId && finishEdit) finishEdit(true);
    const swatch = event.target.closest('[data-color]');
    if (swatch) {
      applyColor(swatch.dataset.color);
      return;
    }
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  toolbar.addEventListener('dblclick', (event) => {
    if (event.target.closest('button, input, select, label')) return;
    handleCommand('windowMaximize');
  });

  helpPanel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  nodePanelEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  mdViewerEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  mdEditorEl.addEventListener('input', () => {
    if (!mdState) return;
    setMdDirty(true);
    clearTimeout(mdSaveTimer);
    mdSaveTimer = setTimeout(() => {
      saveMarkdownFile().catch(() => {});
    }, 1200);
  });

  mdEditorEl.addEventListener('paste', pasteImageFromClipboard);

  searchInput.addEventListener('input', (event) => applySearch(event.target.value));

  fileSearchInput.addEventListener('input', (event) => {
    vault.fileQuery = event.target.value.trim().toLowerCase();
    renderFileTree();
  });
  fileSearchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      fileSearchInput.value = '';
      vault.fileQuery = '';
      renderFileTree();
    }
  });

  fileTreeEl.addEventListener('dragover', (event) => {
    if (event.target !== fileTreeEl) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    fileTreeEl.classList.add('drop-target');
  });
  fileTreeEl.addEventListener('dragleave', (event) => {
    if (event.target === fileTreeEl) fileTreeEl.classList.remove('drop-target');
  });
  fileTreeEl.addEventListener('drop', (event) => {
    if (event.target !== fileTreeEl) return;
    event.preventDefault();
    fileTreeEl.classList.remove('drop-target');
    const sourcePath = event.dataTransfer.getData('text/plain');
    moveVaultItem(sourcePath, vault.path).catch((error) => showToast(`移动失败：${error.message}`));
  });

  if (window.mindApi) window.mindApi.onVaultChanged(handleVaultChanged);

  nodeLinkInput.addEventListener('input', scheduleNodePropsCommit);
  nodeLinkInput.addEventListener('change', commitNodeProps);
  nodeNoteInput.addEventListener('input', scheduleNodePropsCommit);

  layoutModeSelect.addEventListener('change', (event) => {
    mutate(() => {
      ensureSettings().layoutMode = event.target.value;
      layout();
    });
    showToast(event.target.value === 'single' ? '已切换为单向展开' : '已切换为双向展开');
  });

  linkStyleSelect.addEventListener('change', (event) => {
    mutate(() => {
      ensureSettings().linkStyle = event.target.value;
    });
    showToast(event.target.value === 'orthogonal' ? '已切换为直角折线' : '已切换为曲线');
  });

  fileInput.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      loadDocument(await file.text(), file.name);
    } catch (error) {
      showToast(`打开失败：${error.message}`);
    }
    event.target.value = '';
  });

  sidebar.addEventListener('click', (event) => {
    const action = event.target.closest('[data-tree-action]');
    if (action) {
      event.stopPropagation();
      const task = action.dataset.treeAction === 'rename'
        ? renameVaultItem(action.dataset.path)
        : deleteVaultItem(action.dataset.path);
      task.catch((error) => showToast(`操作失败：${error.message}`));
      return;
    }
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  welcomeEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command]');
    if (button) handleCommand(button.dataset.command);
  });

  setSyncState('synced');
  renderFileTree();
  initVault().catch((error) => showToast(`仓库加载失败：${error.message}`));
  if (window.mindApi) window.mindApi.onMenuAction(handleCommand);
}

init();
