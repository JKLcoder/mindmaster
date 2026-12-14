const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const chokidar = require('chokidar');

// 用独立进程交给系统默认程序打开链接，避免 Electron 在异常目标上崩溃。
function launchExternal(target) {
  return new Promise((resolve) => {
    let child;
    try {
      if (process.platform === 'win32') {
        // explorer.exe 可直接打开网址、邮件链接与本地文件，且不经过 shell 解析，
        // 避免网址中的 & ? 等字符被误当成命令分隔符。
        child = spawn('explorer.exe', [String(target)], {
          windowsHide: true,
          detached: true,
          stdio: 'ignore'
        });
      } else if (process.platform === 'darwin') {
        child = spawn('open', [target], { detached: true, stdio: 'ignore' });
      } else {
        child = spawn('xdg-open', [target], { detached: true, stdio: 'ignore' });
      }
    } catch (error) {
      resolve({ ok: false, error: error.message });
      return;
    }
    let settled = false;
    child.once('error', (error) => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: error.message });
      }
    });
    child.once('spawn', () => {
      if (!settled) {
        settled = true;
        child.unref();
        resolve({ ok: true });
      }
    });
  });
}

let mainWindow = null;
let vaultWatcher = null;
const ownWrites = new Map();
const isDev = process.argv.includes('--dev');
const IGNORED_NAMES = new Set(['.git', 'node_modules', '.obsidian', '.workbuddy', 'dist', 'build']);

// 使用独立的用户数据目录，避免与其他 Electron 应用共享 GPU 缓存时产生文件锁冲突。
app.setPath('userData', path.join(app.getPath('appData'), 'MindMaster'));
const CONFIG_FILE = path.join(app.getPath('userData'), 'mindmaster-config.json');
app.commandLine.appendSwitch('no-sandbox');

function sendAction(action) {
  const target = BrowserWindow.getFocusedWindow() || mainWindow;
  if (target && !target.isDestroyed()) {
    target.webContents.send('menu:action', action);
  }
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch (error) {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function isInsideVault(root, target) {
  if (!root || !target) return false;
  const base = path.resolve(root).toLowerCase();
  const resolved = path.resolve(target).toLowerCase();
  return resolved === base || resolved.startsWith(base + path.sep.toLowerCase());
}

function markOwnWrite(filePath) {
  if (!filePath) return;
  ownWrites.set(path.resolve(filePath), Date.now());
}

function isOwnWrite(filePath) {
  if (!filePath) return false;
  const key = path.resolve(filePath);
  const time = ownWrites.get(key);
  if (!time) return false;
  if (Date.now() - time < 2500) return true;
  ownWrites.delete(key);
  return false;
}

function startVaultWatcher(vaultPath) {
  if (vaultWatcher) {
    vaultWatcher.close();
    vaultWatcher = null;
  }
  ownWrites.clear();
  if (!vaultPath || !fs.existsSync(vaultPath)) return;
  vaultWatcher = chokidar.watch(vaultPath, {
    ignoreInitial: true,
    depth: 12,
    ignored: /(^|[\/\\])(\.git|node_modules|\.obsidian|\.workbuddy|dist|build)([\/\\]|$)/,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 }
  });
  const notify = (type, filePath) => {
    if (!mainWindow || mainWindow.isDestroyed() || isOwnWrite(filePath)) return;
    mainWindow.webContents.send('vault:changed', { type, path: filePath });
  };
  vaultWatcher
    .on('add', (filePath) => notify('add', filePath))
    .on('change', (filePath) => notify('change', filePath))
    .on('unlink', (filePath) => notify('unlink', filePath))
    .on('addDir', (filePath) => notify('addDir', filePath))
    .on('unlinkDir', (filePath) => notify('unlinkDir', filePath));
}

const MAX_MD_BYTES = 5 * 1024 * 1024;

function isMarkdownFile(filePath) {
  return /\.(md|markdown)$/i.test(String(filePath || ''));
}

// 统一解析节点链接：网址原样返回，本地目标解析为绝对路径并做安全校验。
function resolveLinkTarget(raw) {
  let target = String(raw || '').trim();
  if (!target) return { ok: false, error: '链接为空' };
  try {
    if (/^file:\/\//i.test(target)) {
      const parsed = new URL(target);
      if (parsed.protocol !== 'file:') return { ok: false, error: '不支持的链接协议' };
      let filePath = decodeURIComponent(parsed.pathname);
      if (process.platform === 'win32' && /^\/[a-z]:/i.test(filePath)) filePath = filePath.slice(1);
      target = filePath;
    } else if (!/^(https?|mailto):/i.test(target)) {
      const schemeMatch = target.match(/^([a-z][a-z0-9+.-]*):/i);
      if (schemeMatch && schemeMatch[1].length > 1 && !/^[a-z]:$/i.test(schemeMatch[1])) {
        return { ok: false, error: '只支持 http(s)、mailto 或本地文件' };
      }
      const config = readConfig();
      const base = config.vaultPath && fs.existsSync(config.vaultPath) ? config.vaultPath : app.getAppPath();
      target = path.isAbsolute(target) ? target : path.resolve(base, target);
    }
    if (/[\r\n]/.test(target)) return { ok: false, error: '链接包含非法字符' };
    return { ok: true, target };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function scanTree(root, dir, depth = 0, hiddenDirs = null) {
  if (depth > 12) return [];
  if (hiddenDirs === null) {
    const config = readConfig();
    hiddenDirs = Array.isArray(config.hiddenDirs)
      ? config.hiddenDirs.map((item) => String(item).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase()).filter(Boolean)
      : [];
  }
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    return [];
  }
  const items = [];
  entries.forEach((entry) => {
    if (entry.name.startsWith('.') || IGNORED_NAMES.has(entry.name)) return;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const rel = path.relative(root, fullPath).split(path.sep).join('/').toLowerCase();
      if (hiddenDirs.some((hidden) => rel === hidden || rel.startsWith(hidden + '/'))) return;
      items.push({ type: 'dir', name: entry.name, path: fullPath, children: scanTree(root, fullPath, depth + 1, hiddenDirs) });
    } else if (entry.isFile()) {
      items.push({ type: 'file', name: entry.name, path: fullPath, openable: /\.(md|markdown|json)$/i.test(entry.name) });
    }
  });
  items.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  return items;
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '新建', accelerator: 'CmdOrCtrl+N', click: () => sendAction('new') },
        { label: '打开...', accelerator: 'CmdOrCtrl+O', click: () => sendAction('open') },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => sendAction('save') },
        { label: '另存为...', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendAction('saveAs') },
        { type: 'separator' },
        { label: '导出 SVG...', accelerator: 'CmdOrCtrl+E', click: () => sendAction('exportSvg') },
        { type: 'separator' },
        { role: 'quit', label: '退出' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', click: () => sendAction('undo') },
        { label: '重做', click: () => sendAction('redo') },
        { type: 'separator' },
        { label: '添加子节点 (Tab)', click: () => sendAction('addChild') },
        { label: '添加同级节点 (Enter)', click: () => sendAction('addSibling') },
        { label: '重命名', click: () => sendAction('edit') },
        { label: '链接与备注...', click: () => sendAction('nodeInfo') },
        { label: '删除节点', click: () => sendAction('delete') }
      ]
    },
    {
      label: '仓库',
      submenu: [
        { label: '选择仓库...', click: () => sendAction('pickVault') },
        { label: '新建导图', click: () => sendAction('newVaultFile') },
        { label: '新建文件夹', click: () => sendAction('newVaultFolder') },
        { label: '刷新文件树', click: () => sendAction('refreshTree') },
        { type: 'separator' },
        { label: '导入当前导图到仓库', click: () => sendAction('importCurrent') }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '自动布局', click: () => sendAction('layout') },
        { label: '适应窗口', click: () => sendAction('fit') },
        { type: 'separator' },
        { label: '放大', click: () => sendAction('zoomIn') },
        { label: '缩小', click: () => sendAction('zoomOut') },
        { label: '重置缩放', click: () => sendAction('zoomReset') },
        ...(isDev ? [{ type: 'separator' }, { role: 'toggleDevTools', label: '开发者工具' }] : [])
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '快捷键说明', click: () => sendAction('help') },
        { label: '关于 MindMaster', click: () => sendAction('about') }
      ]
    }
  ];
  return Menu.buildFromTemplate(template);
}

function registerIpc() {
  ipcMain.handle('dialog:openJson', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '打开思维导图',
      properties: ['openFile'],
      filters: [
        { name: '思维导图 JSON', extensions: ['json'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    try {
      const filePath = result.filePaths[0];
      const content = fs.readFileSync(filePath, 'utf8');
      return { ok: true, filePath, content };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('dialog:saveJson', async (_event, options = {}) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '保存思维导图',
      defaultPath: options.defaultName || 'mind-map.json',
      filters: [
        { name: '思维导图 JSON', extensions: ['json'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(result.filePath, options.content || '', 'utf8');
      return { ok: true, filePath: result.filePath };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('dialog:exportSvg', async (_event, options = {}) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 SVG',
      defaultPath: options.defaultName || 'mind-map.svg',
      filters: [{ name: 'SVG 图片', extensions: ['svg'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(result.filePath, options.content || '', 'utf8');
      return { ok: true, filePath: result.filePath };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('clipboard:writeText', async (_event, options = {}) => {
    try {
      const { clipboard } = require('electron');
      clipboard.writeText(String(options.text || ''));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('file:writeText', async (_event, options = {}) => {
    try {
      fs.writeFileSync(options.filePath, options.content || '', 'utf8');
      return { ok: true, filePath: options.filePath };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('dialog:pickLinkFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地文件作为节点链接',
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    return { ok: true, filePath: result.filePaths[0] };
  });

  ipcMain.handle('link:open', async (_event, options = {}) => {
    const resolved = resolveLinkTarget(options.target);
    if (!resolved.ok) return resolved;
    const target = resolved.target;
    if (!/^(https?|mailto):/i.test(target) && !fs.existsSync(target)) {
      return { ok: false, error: '文件不存在' };
    }
    return await launchExternal(target);
  });

  // 打开仓库内的目录/文件：用 shell.openPath 交给系统默认程序，
  // 不用 explorer.exe + windowsHide，避免文件夹窗口被隐藏。
  ipcMain.handle('shell:openPath', async (_event, options = {}) => {
    const config = readConfig();
    const target = String(options.path || '').trim();
    if (!target) return { ok: false, error: '路径为空' };
    if (!isInsideVault(config.vaultPath, target)) return { ok: false, error: '路径不在当前仓库内' };
    if (!fs.existsSync(target)) return { ok: false, error: '路径不存在' };
    const error = await shell.openPath(target);
    return error ? { ok: false, error } : { ok: true };
  });

  ipcMain.handle('md:read', async (_event, options = {}) => {
    const resolved = resolveLinkTarget(options.target);
    if (!resolved.ok) return resolved;
    const filePath = resolved.target;
    if (/^(https?|mailto):/i.test(filePath)) return { ok: false, error: '不是本地文件' };
    if (!isMarkdownFile(filePath)) return { ok: false, error: '不是 Markdown 文件' };
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return { ok: false, error: '目标不是文件' };
      if (stat.size > MAX_MD_BYTES) return { ok: false, error: '文件过大（上限 5 MB）' };
      const content = fs.readFileSync(filePath, 'utf8');
      return { ok: true, filePath, content, mtime: stat.mtimeMs };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('md:write', async (_event, options = {}) => {
    const resolved = resolveLinkTarget(options.target);
    if (!resolved.ok) return resolved;
    const filePath = resolved.target;
    if (/^(https?|mailto):/i.test(filePath)) return { ok: false, error: '不是本地文件' };
    if (!isMarkdownFile(filePath)) return { ok: false, error: '不是 Markdown 文件' };
    if (typeof options.expectedMtime === 'number' && fs.existsSync(filePath)) {
      const current = fs.statSync(filePath).mtimeMs;
      if (Math.abs(current - options.expectedMtime) > 1) {
        return { ok: false, conflict: true, error: '文件已被外部修改' };
      }
    }
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, options.content || '', 'utf8');
      const stat = fs.statSync(filePath);
      markOwnWrite(filePath);
      return { ok: true, filePath, mtime: stat.mtimeMs };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:get', async () => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) {
      return { ok: true, config, valid: false, tree: [] };
    }
    return {
      ok: true,
      config,
      valid: true,
      tree: scanTree(config.vaultPath, config.vaultPath)
    };
  });

  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择仓库目录',
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    const vaultPath = result.filePaths[0];
    const config = readConfig();
    config.vaultPath = vaultPath;
    config.lastFile = null;
    config.hiddenDirs = [];
    writeConfig(config);
    startVaultWatcher(vaultPath);
    return { ok: true, path: vaultPath, tree: scanTree(vaultPath, vaultPath, 0, []) };
  });

  ipcMain.handle('vault:setLastFile', async (_event, options = {}) => {
    const config = readConfig();
    config.lastFile = options.filePath || null;
    writeConfig(config);
    return { ok: true };
  });

  ipcMain.handle('vault:tree', async () => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '仓库目录不存在' };
    return { ok: true, tree: scanTree(config.vaultPath, config.vaultPath) };
  });

  ipcMain.handle('vault:setHiddenDirs', async (_event, options = {}) => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const list = Array.isArray(options.hiddenDirs) ? options.hiddenDirs : [];
    const normalized = [];
    list.forEach((raw) => {
      const segments = String(raw || '').replace(/\\/g, '/').split('/').filter((part) => part && part !== '.');
      if (!segments.length || segments.includes('..')) return;
      const parts = segments;
      const abs = path.resolve(config.vaultPath, ...parts);
      if (!isInsideVault(config.vaultPath, abs)) return;
      const rel = path.relative(config.vaultPath, abs).split(path.sep).join('/');
      if (!normalized.includes(rel)) normalized.push(rel);
    });
    config.hiddenDirs = normalized;
    writeConfig(config);
    return { ok: true, hiddenDirs: normalized, tree: scanTree(config.vaultPath, config.vaultPath) };
  });

  ipcMain.handle('vault:stat', async (_event, options = {}) => {
    const config = readConfig();
    if (!isInsideVault(config.vaultPath, options.filePath)) return { ok: false, error: '文件不在仓库内' };
    try {
      const stat = fs.statSync(options.filePath);
      return { ok: true, mtimeMs: stat.mtimeMs, size: stat.size };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:read', async (_event, options = {}) => {
    const config = readConfig();
    if (!isInsideVault(config.vaultPath, options.filePath)) return { ok: false, error: '文件不在仓库内' };
    try {
      const stat = fs.statSync(options.filePath);
      return { ok: true, content: fs.readFileSync(options.filePath, 'utf8'), mtimeMs: stat.mtimeMs };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:write', async (_event, options = {}) => {
    const config = readConfig();
    if (!isInsideVault(config.vaultPath, options.filePath)) return { ok: false, error: '文件不在仓库内' };
    try {
      fs.mkdirSync(path.dirname(options.filePath), { recursive: true });
      fs.writeFileSync(options.filePath, options.content || '', 'utf8');
      const stat = fs.statSync(options.filePath);
      markOwnWrite(options.filePath);
      return { ok: true, filePath: options.filePath, mtimeMs: stat.mtimeMs };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:create', async (_event, options = {}) => {
    const config = readConfig();
    const name = String(options.name || '').trim();
    const parent = options.parentPath || config.vaultPath;
    const target = path.join(parent, name);
    if (!name || name.includes('/') || name.includes('\\')) return { ok: false, error: '名称不合法' };
    if (!isInsideVault(config.vaultPath, target)) return { ok: false, error: '目标不在仓库内' };
    if (fs.existsSync(target)) return { ok: false, error: '同名项已存在' };
    try {
      if (options.type === 'dir') fs.mkdirSync(target, { recursive: true });
      else fs.writeFileSync(target, '', 'utf8');
      markOwnWrite(target);
      return { ok: true, path: target, tree: scanTree(config.vaultPath, config.vaultPath) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  // ===== 导图绑定目录：选目录 / 列目录内 md / 在目录内创建同名文档 =====
  function resolveDocDirPath(vaultPath, docDir) {
    const rel = String(docDir || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!rel) return { ok: false, error: '导图尚未绑定文档目录' };
    if (rel.split('/').includes('..')) return { ok: false, error: '目录路径不合法' };
    const abs = path.resolve(vaultPath, rel);
    if (!isInsideVault(vaultPath, abs)) return { ok: false, error: '绑定目录不在当前仓库内' };
    return { ok: true, abs, rel };
  }

  // ===== 图片目录：选择 / 保存设置 / 保存粘贴进来的图片 =====
  ipcMain.handle('image:pickDir', async () => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择粘贴图片的保存目录（需位于仓库内）',
      defaultPath: config.imageDir ? path.join(config.vaultPath, config.imageDir) : config.vaultPath,
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    const chosen = result.filePaths[0];
    if (!isInsideVault(config.vaultPath, chosen)) return { ok: false, error: '所选目录不在当前仓库内' };
    const rel = path.relative(config.vaultPath, chosen).split(path.sep).join('/');
    return { ok: true, absPath: chosen, relPath: rel };
  });

  ipcMain.handle('image:setDir', async (_event, options = {}) => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const rel = String(options.imageDir || '').trim();
    if (!rel) {
      delete config.imageDir;
      writeConfig(config);
      return { ok: true, imageDir: '' };
    }
    const resolved = resolveDocDirPath(config.vaultPath, rel);
    if (!resolved.ok) return resolved;
    const normalized = path.relative(config.vaultPath, resolved.abs).split(path.sep).join('/');
    config.imageDir = normalized;
    writeConfig(config);
    fs.mkdirSync(resolved.abs, { recursive: true });
    return { ok: true, imageDir: normalized, absPath: resolved.abs };
  });

  ipcMain.handle('image:save', async (_event, options = {}) => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const relDir = String(config.imageDir || '').trim();
    if (!relDir) return { ok: false, error: '请先设置图片保存目录' };
    const resolved = resolveDocDirPath(config.vaultPath, relDir);
    if (!resolved.ok) return resolved;
    const mdPath = String(options.mdPath || '');
    if (!isInsideVault(config.vaultPath, mdPath)) return { ok: false, error: '当前文档不在仓库内' };
    const mime = String(options.mime || 'image/png').toLowerCase();
    const extMap = {
      'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg',
      'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp'
    };
    const ext = extMap[mime] || 'png';
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const name = `paste-${stamp}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const target = path.join(resolved.abs, name);
    try {
      fs.mkdirSync(resolved.abs, { recursive: true });
      fs.writeFileSync(target, Buffer.from(String(options.data || ''), 'base64'));
      markOwnWrite(target);
      const relToMd = path.relative(path.dirname(mdPath), target).split(path.sep).join('/');
      return {
        ok: true,
        absPath: target,
        relPath: relToMd,
        vaultRelPath: path.relative(config.vaultPath, target).split(path.sep).join('/')
      };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  function listMdInDir(vaultPath, dirAbs, relBase, out = []) {
    let entries;
    try { entries = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch (error) { return out; }
    entries.forEach((entry) => {
      if (entry.name.startsWith('.') || IGNORED_NAMES.has(entry.name)) return;
      const full = path.join(dirAbs, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) listMdInDir(vaultPath, full, rel, out);
      else if (entry.isFile() && isMarkdownFile(entry.name)) {
        out.push({ name: entry.name, relPath: rel, absPath: full });
      }
    });
    return out;
  }

  ipcMain.handle('link:pickDir', async () => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择该导图的文档目录（需位于仓库内）',
      defaultPath: config.vaultPath,
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    const chosen = result.filePaths[0];
    if (!isInsideVault(config.vaultPath, chosen)) return { ok: false, error: '所选目录不在当前仓库内' };
    const rel = path.relative(config.vaultPath, chosen).split(path.sep).join('/');
    return { ok: true, absPath: chosen, relPath: rel };
  });

  ipcMain.handle('link:listDocs', async (_event, options = {}) => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const resolved = resolveDocDirPath(config.vaultPath, options.docDir);
    if (!resolved.ok) return resolved;
    if (!fs.existsSync(resolved.abs)) return { ok: true, docs: [] };
    const docs = listMdInDir(config.vaultPath, resolved.abs, resolved.rel, []);
    docs.sort((a, b) => a.relPath.localeCompare(b.relPath, 'zh-CN'));
    return { ok: true, docs, dirAbs: resolved.abs, dirRel: resolved.rel };
  });

  ipcMain.handle('link:createDoc', async (_event, options = {}) => {
    const config = readConfig();
    if (!config.vaultPath || !fs.existsSync(config.vaultPath)) return { ok: false, error: '请先选择仓库' };
    const resolved = resolveDocDirPath(config.vaultPath, options.docDir);
    if (!resolved.ok) return resolved;
    let name = String(options.name || '').trim();
    name = name.replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/^\.+|\.+$/g, '').trim();
    if (!name) name = '未命名';
    if (name.length > 120) name = name.slice(0, 120);
    const target = path.join(resolved.abs, `${name}.md`);
    if (!isInsideVault(config.vaultPath, target)) return { ok: false, error: '目标不在仓库内' };
    const relPath = path.relative(config.vaultPath, target).split(path.sep).join('/');
    if (fs.existsSync(target)) return { ok: true, existed: true, relPath, absPath: target };
    try {
      fs.mkdirSync(resolved.abs, { recursive: true });
      const content = `# ${name}\n\n`;
      fs.writeFileSync(target, content, 'utf8');
      markOwnWrite(target);
      return { ok: true, existed: false, relPath, absPath: target, tree: scanTree(config.vaultPath, config.vaultPath) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:rename', async (_event, options = {}) => {
    const config = readConfig();
    const name = String(options.name || '').trim();
    const source = options.path;
    const target = path.join(path.dirname(source || ''), name);
    if (!name || name.includes('/') || name.includes('\\')) return { ok: false, error: '名称不合法' };
    if (!isInsideVault(config.vaultPath, source) || !isInsideVault(config.vaultPath, target)) {
      return { ok: false, error: '目标不在仓库内' };
    }
    if (fs.existsSync(target)) return { ok: false, error: '同名项已存在' };
    try {
      fs.renameSync(source, target);
      markOwnWrite(source);
      markOwnWrite(target);
      if (config.lastFile === source) {
        config.lastFile = target;
        writeConfig(config);
      }
      return { ok: true, path: target, tree: scanTree(config.vaultPath, config.vaultPath) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:move', async (_event, options = {}) => {
    const config = readConfig();
    const source = options.sourcePath;
    const targetDir = options.targetDir;
    if (!isInsideVault(config.vaultPath, source) || !isInsideVault(config.vaultPath, targetDir)) {
      return { ok: false, error: '目标不在仓库内' };
    }
    try {
      if (!fs.existsSync(source)) return { ok: false, error: '源文件或文件夹不存在' };
      if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
        return { ok: false, error: '目标文件夹不存在' };
      }
      const target = path.join(targetDir, path.basename(source));
      if (!isInsideVault(config.vaultPath, target)) return { ok: false, error: '目标不在仓库内' };
      if (path.resolve(source) === path.resolve(target)) return { ok: false, error: '已在目标位置' };
      if (fs.statSync(source).isDirectory()
        && (path.resolve(target) === path.resolve(source)
          || path.resolve(target).startsWith(path.resolve(source) + path.sep))) {
        return { ok: false, error: '不能把文件夹移动到自身内部' };
      }
      if (fs.existsSync(target)) return { ok: false, error: '目标位置已有同名项' };
      fs.renameSync(source, target);
      markOwnWrite(source);
      markOwnWrite(target);
      if (config.lastFile === source) {
        config.lastFile = target;
        writeConfig(config);
      }
      return { ok: true, path: target, tree: scanTree(config.vaultPath, config.vaultPath) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('vault:delete', async (_event, options = {}) => {
    const config = readConfig();
    if (!isInsideVault(config.vaultPath, options.path)) return { ok: false, error: '目标不在仓库内' };
    try {
      await shell.trashItem(options.path);
      markOwnWrite(options.path);
      if (config.lastFile === options.path) {
        config.lastFile = null;
        writeConfig(config);
      }
      return { ok: true, tree: scanTree(config.vaultPath, config.vaultPath) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
    return true;
  });

  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });

  ipcMain.handle('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return true;
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: 'MindMaster - 思维导图',
    backgroundColor: '#f7f9fc',
    frame: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('渲染进程已退出：', details);
  });
  mainWindow.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error('页面加载失败：', code, description, url);
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerIpc();
  Menu.setApplicationMenu(null);
  createWindow();
  const config = readConfig();
  if (config.vaultPath) startVaultWatcher(config.vaultPath);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
