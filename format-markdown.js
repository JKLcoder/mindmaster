(function (global) {
  'use strict';

  function splitFrontmatter(text) {
    const normalized = String(text || '').replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    if (!lines.length || lines[0].trim() !== '---') return { frontmatter: '', body: normalized };
    let end = -1;
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') {
        end = i;
        break;
      }
    }
    if (end < 0) return { frontmatter: '', body: normalized };
    return { frontmatter: lines.slice(1, end).join('\n'), body: lines.slice(end + 1).join('\n') };
  }

  function unquote(value) {
    const text = String(value || '').trim();
    if (text.length >= 2 && ((text[0] === '"' && text[text.length - 1] === '"') || (text[0] === "'" && text[text.length - 1] === "'"))) {
      return text.slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\');
    }
    return text;
  }

  function parseScalar(value) {
    const text = String(value || '').trim();
    if (text === '') return '';
    if (/^".*"$|^'.*'$/.test(text)) return unquote(text);
    if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
    if (text === 'true') return true;
    if (text === 'false') return false;
    return text;
  }

  function splitEntry(line) {
    let quote = null;
    let escaped = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && quote) {
        escaped = true;
        continue;
      }
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === ':' && (i === line.length - 1 || /\s/.test(line[i + 1]))) {
        return { key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
      }
    }
    return null;
  }

  function parseFrontmatter(text) {
    const result = {};
    const lines = String(text || '').split('\n');
    let section = null;
    for (let i = 0; i < lines.length; i += 1) {
      const raw = lines[i];
      if (!raw.trim() || raw.trim().startsWith('#')) continue;
      const indent = raw.match(/^\s*/)[0].length;
      const line = raw.trim();
      if (indent === 0) {
        section = null;
        const match = splitEntry(line);
        if (!match) continue;
        const key = unquote(match.key);
        const value = match.value.trim();
        if (value === '') {
          section = key;
          result[key] = key === 'collapsed' ? [] : {};
        } else {
          result[key] = parseScalar(value);
        }
        continue;
      }
      if (!section) continue;
      if (line.startsWith('- ')) {
        if (!Array.isArray(result[section])) result[section] = [];
        result[section].push(unquote(line.slice(2)));
        continue;
      }
      const match = splitEntry(line);
      if (!match || typeof result[section] !== 'object' || Array.isArray(result[section])) continue;
      const key = unquote(match.key);
      const value = match.value.trim();
      if (value === '|' || value === '>') {
        const parts = [];
        let j = i + 1;
        while (j < lines.length) {
          const next = lines[j];
          if (!next.trim()) {
            parts.push('');
            j += 1;
            continue;
          }
          const nextIndent = next.match(/^\s*/)[0].length;
          if (nextIndent <= indent) break;
          parts.push(next.slice(Math.min(next.length, indent + 2)));
          j += 1;
        }
        result[section][key] = parts.join('\n').replace(/\n+$/, '');
        i = j - 1;
      } else {
        result[section][key] = parseScalar(value);
      }
    }
    return result;
  }

  function parseOutline(text) {
    const roots = [];
    const stack = [];
    String(text || '').split('\n').forEach((raw) => {
      if (!raw.trim()) return;
      const indent = raw.match(/^\s*/)[0].length;
      const content = raw.trim();
      if (content.startsWith('- ')) {
        const node = { text: content.slice(2).trim() || '未命名', children: [] };
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
        if (stack.length) stack[stack.length - 1].node.children.push(node);
        else roots.push(node);
        stack.push({ indent, node });
      } else if (stack.length) {
        const node = stack[stack.length - 1].node;
        node.text += '\n' + content;
      }
    });
    return roots;
  }

  function buildDoc(frontmatter, roots, fallbackTitle) {
    const nodes = {};
    let rootOutline;
    if (roots.length === 1) {
      rootOutline = roots[0];
    } else {
      rootOutline = { text: frontmatter.title || fallbackTitle || '中心主题', children: roots };
    }

    function add(node, parentId, parentPath) {
      const id = parentId === null ? 'root' : `n${Object.keys(nodes).length + 1}`;
      const nodePath = parentId === null ? node.text : `${parentPath} / ${node.text}`;
      const current = {
        id,
        text: node.text,
        parentId,
        children: [],
        color: 'white',
        collapsed: false,
        link: '',
        note: '',
        x: 0,
        y: 0,
        side: 'right'
      };
      nodes[id] = current;
      if (parentId) nodes[parentId].children.push(id);
      if (frontmatter.colors) {
        const color = frontmatter.colors[nodePath] || frontmatter.colors[node.text];
        if (color) current.color = String(color);
      }
      if (Array.isArray(frontmatter.collapsed) && (frontmatter.collapsed.includes(nodePath) || frontmatter.collapsed.includes(node.text))) {
        current.collapsed = true;
      }
      if (frontmatter.links) {
        const link = frontmatter.links[nodePath] || frontmatter.links[node.text];
        if (link !== undefined && link !== null && link !== '') current.link = String(link);
      }
      if (frontmatter.notes) {
        const note = frontmatter.notes[nodePath] !== undefined
          ? frontmatter.notes[nodePath]
          : frontmatter.notes[node.text];
        if (note !== undefined && note !== null && note !== '') current.note = String(note);
      }
      node.children.forEach((child) => add(child, id, nodePath));
    }

    add(rootOutline, null, '');
    return {
      version: 1,
      title: frontmatter.title || rootOutline.text || fallbackTitle || '未命名',
      rootId: 'root',
      docDir: frontmatter.docDir ? String(frontmatter.docDir) : '',
      settings: {
        layoutMode: frontmatter.layoutMode === 'single' ? 'single' : 'bidirectional',
        linkStyle: frontmatter.linkStyle === 'orthogonal' ? 'orthogonal' : 'curved'
      },
      nodes
    };
  }

  function yamlString(value) {
    const text = String(value === undefined || value === null ? '' : value);
    if (text === '' || /^[-?:,[\]{}#&*!|>'"%@`]/.test(text) || text.includes(':') || text.includes('#') || text.trim() !== text || /^(true|false|null)$/i.test(text) || /^-?\d+(\.\d+)?$/.test(text)) {
      return JSON.stringify(text);
    }
    return text;
  }

  // 普通 Markdown 列表也能被 parse 导入，节点跳转只认文件头的顶层版本标记。
  function isMindMap(text) {
    const { frontmatter } = splitFrontmatter(text);
    return /^mindmaster[ \t]*:[ \t]+(?:1|"1"|'1')(?:[ \t]+#.*)?[ \t]*$/m.test(frontmatter);
  }

  function parse(text, fallbackTitle) {
    const pieces = splitFrontmatter(text);
    const frontmatter = parseFrontmatter(pieces.frontmatter);
    const roots = parseOutline(pieces.body);
    if (!roots.length) return null;
    return buildDoc(frontmatter, roots, fallbackTitle);
  }

  function serialize(doc) {
    if (!doc || !doc.nodes || !doc.nodes[doc.rootId]) return '';
    const settings = doc.settings || {};
    const lines = [
      '---',
      'mindmaster: 1',
      `title: ${yamlString(doc.title || '未命名')}`
    ];
    if (doc.docDir) lines.push(`docDir: ${yamlString(doc.docDir)}`);
    lines.push(
      `layoutMode: ${yamlString(settings.layoutMode || 'bidirectional')}`,
      `linkStyle: ${yamlString(settings.linkStyle || 'curved')}`
    );

    const colorEntries = [];
    const collapsedEntries = [];
    const linkEntries = [];
    const noteEntries = [];
    function collect(node, parentPath) {
      const nodePath = parentPath ? `${parentPath} / ${node.text}` : node.text;
      if (node.color && node.color !== 'white') colorEntries.push([nodePath, node.color]);
      if (node.collapsed && node.children.length) collapsedEntries.push(nodePath);
      if (node.link) linkEntries.push([nodePath, node.link]);
      if (node.note) noteEntries.push([nodePath, node.note]);
      node.children.forEach((childId) => {
        const child = doc.nodes[childId];
        if (child) collect(child, nodePath);
      });
    }
    collect(doc.nodes[doc.rootId], '');

    if (colorEntries.length) {
      lines.push('colors:');
      colorEntries.forEach(([key, value]) => lines.push(`  ${yamlString(key)}: ${yamlString(value)}`));
    }
    if (collapsedEntries.length) {
      lines.push('collapsed:');
      collapsedEntries.forEach((item) => lines.push(`  - ${yamlString(item)}`));
    }
    if (linkEntries.length) {
      lines.push('links:');
      linkEntries.forEach(([key, value]) => lines.push(`  ${yamlString(key)}: ${yamlString(value)}`));
    }
    if (noteEntries.length) {
      lines.push('notes:');
      noteEntries.forEach(([key, value]) => {
        const text = String(value);
        if (text.includes('\n')) {
          lines.push(`  ${yamlString(key)}: |`);
          text.split('\n').forEach((part) => lines.push(`    ${part}`));
        } else {
          lines.push(`  ${yamlString(key)}: ${yamlString(text)}`);
        }
      });
    }

    lines.push('---', '');

    function emit(node, depth) {
      const parts = String(node.text || '未命名').replace(/\r/g, '').split('\n');
      lines.push(`${'  '.repeat(depth)}- ${parts[0]}`);
      parts.slice(1).forEach((part) => lines.push(`${'  '.repeat(depth)}  ${part}`));
      node.children.forEach((childId) => {
        const child = doc.nodes[childId];
        if (child) emit(child, depth + 1);
      });
    }
    emit(doc.nodes[doc.rootId], 0);
    return `${lines.join('\n')}\n`;
  }

  global.MindFormat = { parse, serialize, isMindMap };
})(window);
