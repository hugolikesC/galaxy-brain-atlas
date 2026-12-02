'use strict';

const skippedFolders = new Set(['Attachments', 'node_modules', '__pycache__']);
const skippedNames = new Set(['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
const sensitiveText = /\/(?:Users|Volumes|home|private|var)\/|\b(?:bearer|password|secret|token)\s*[=:]\s*\S+|https?:\/\/\S+|\b[^\s@]+@[^\s@]+\.\w+/i;
const emptyPreview = 'Open this note in Obsidian to read it.';
const stem = path => path.split('/').pop().replace(/\.md$/i, '');
const parentOf = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const inTree = (path, prefix) => path === prefix || path.startsWith(prefix + '/');
const encodePath = path => path.split('/').map(encodeURIComponent).join('/');

function firstParagraph(body) {
  for (let paragraph of body.trim().split(/\n\s*\n/)) {
    if (paragraph.split('\n').some(line => /^\s*(?:#|>|\||[-*] |\[\[|!\[)/.test(line))) continue;
    paragraph = paragraph.replace(/\[\[([^\]\n]+)\]\]/g, (_, link) => link.split('|').pop().split('/').pop());
    paragraph = paragraph.replace(/\[([^\[\]\n]*)\]\((?:<[^>\n]+>|[^()\s]+)(?:\s+["'][^"']*["'])?\)/g, '$1');
    if (sensitiveText.test(paragraph)) continue;
    const line = paragraph.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    if (line) return line.length <= 380 ? line : line.slice(0, 377).replace(/\s+\S*$/, '') + '…';
  }
  return emptyPreview;
}

function describe(file, text, cached) {
  let body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const frontmatter = { ...(cached?.frontmatter || {}) };
  body = body.replace(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/, (_, yaml) => {
    for (const line of yaml.split('\n')) {
      const pair = /^(work_id|record_id|cve_id|vendor|title):\s*(.*?)\s*$/.exec(line);
      if (pair && typeof frontmatter[pair[1]] !== 'string') frontmatter[pair[1]] = pair[2].replace(/^["']|["']$/g, '');
    }
    return '';
  });
  // Mask code, comments and inline literals before deriving a note preview.
  const clean = [];
  let fence = null;
  for (const line of body.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
    } else if (marker) {
      fence = marker[1];
    } else {
      clean.push(line);
    }
  }
  body = clean.join('\n').replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)|(`+)[^\n]*?\1/g, '');
  const firstHeading = /^#\s+(.+?)\s*$/m.exec(body)?.[1];
  let heading = typeof frontmatter.title === 'string' && frontmatter.title || firstHeading || stem(file.path);
  if (sensitiveText.test(heading)) heading = stem(file.path);
  const key = ['work_id', 'record_id', 'cve_id'].find(name => typeof frontmatter[name] === 'string' && frontmatter[name]);
  let identity = key ? key + ':' + frontmatter[key] : '';
  if (sensitiveText.test(identity)) identity = '';
  return { heading, identity, vendor: frontmatter.vendor || '', summary: firstParagraph(body) };
}

async function checksum(text) {
  if (globalThis.crypto?.subtle) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  }
  try { return require('crypto').createHash('sha256').update(text).digest('hex'); }
  catch { return ''; }
}

function allowPath(path, sections) {
  const parts = path.split('/');
  return /\.md$/i.test(path) && !skippedNames.has(parts[parts.length - 1]) &&
    !parts.some(part => !part || part.startsWith('.') || skippedFolders.has(part)) &&
    (parts.length === 1 || sections.has(parts[0]));
}

// Obsidian's desktop file listing can include linked folders. Match the
// portable atlas policy by excluding symlinks, including links into the vault.
async function physicalPathChecker(adapter) {
  if (typeof adapter.getBasePath !== 'function') return async () => true;
  const fs = require('fs').promises;
  const path = require('path');
  const root = await fs.realpath(adapter.getBasePath());
  return async relative => {
    const expected = path.join(root, relative);
    try { return (await fs.realpath(expected)).normalize('NFC') === expected.normalize('NFC'); }
    catch { return false; }
  };
}

async function mapBatches(items, fn) {
  const result = [];
  for (let start = 0; start < items.length; start += 20) {
    result.push(...await Promise.all(items.slice(start, start + 20).map(fn)));
  }
  return result;
}

function uniquePairs(oldPaths, newPaths, oldKey, newKey) {
  function singles(paths, keyOf) {
    const values = new Map();
    for (const p of paths) {
      const key = keyOf(p);
      if (key) values.set(key, values.has(key) ? null : p);
    }
    return values;
  }
  const previous = singles(oldPaths, oldKey), current = singles(newPaths, newKey);
  return Array.from(previous).filter(([k, path]) => path && current.get(k)).map(([k, path]) => [path, current.get(k)]);
}

async function createAtlasStore(app, { seedPath = 'Neural Atlas.html' } = {}) {
  const source = await app.vault.adapter.read(seedPath);
  const payload = /\.json$/i.test(seedPath) ? source :
    /<script\b(?=[^>]*\bid=["']data["'])(?=[^>]*\btype=["']application\/json["'])[^>]*>([\s\S]*?)<\/script>/i.exec(source)?.[1];
  if (!payload) throw new Error('The atlas seed is missing its graph data.');
  const seed = JSON.parse(payload);
  if (!Array.isArray(seed.nodes) || !seed.nodes.length || !Array.isArray(seed.groups) || seed.hubs?.length !== seed.groups.length) {
    throw new Error('The atlas seed does not contain its notes and galaxy hubs.');
  }
  const seedMap = new Map(seed.nodes.map(n => [decodeURIComponent(n.file), n]));
  const seedPaths = seed.nodes.map(n => decodeURIComponent(n.file));
  const sections = new Set(seedPaths.filter(p => p.includes('/')).map(p => p.split('/')[0]));
  const info = seed.atlasRefresh?.notes || {};
  const directoryVotes = new Map();
  for (const [path, node] of seedMap) {
    if (node.group < 0) continue;
    for (let parent = parentOf(path); parent; parent = parentOf(parent)) {
      if (!directoryVotes.has(parent)) directoryVotes.set(parent, new Map());
      const votes = directoryVotes.get(parent);
      votes.set(node.group, (votes.get(node.group) || 0) + 1);
    }
  }
  function branch(path) {
    for (let parent = parentOf(path); parent; parent = parentOf(parent)) {
      const votes = directoryVotes.get(parent);
      if (votes?.size) return [...votes].sort((a,b) => b[1] - a[1] || a[0] - b[0])[0][0];
    }
    return 0;
  }

  const realFile = await physicalPathChecker(app.vault.adapter);
  const content = new Map();
  const moved = new Map();
  function invalidate(path) { content.delete(path); }
  function remove(prefix) {
    for (const key of content.keys()) if (inTree(key, prefix)) content.delete(key);
  }
  function rename(oldPath, newPath) {
    remove(oldPath); remove(newPath);
    for (const path of seedPaths) {
      const current = moved.get(path) ?? path;
      if (inTree(current, oldPath)) moved.set(path, newPath + current.slice(oldPath.length));
    }
  }
  async function readInfo(file) {
    const path = file.path, stamp = file.stat.mtime + '/' + file.stat.size;
    if (content.get(path)?.stamp === stamp) return content.get(path).promise;
    const promise = (async () => {
      if (!await realFile(path)) return null;
      const cached = app.metadataCache.getFileCache(file);
      const text = await app.vault.cachedRead(file);
      return { path, ...describe(file, text, cached), digest: await checksum(text) };
    })();
    content.set(path, {stamp, promise});
    try { return await promise; }
    catch (e) {
      if (content.get(path)?.promise === promise) content.delete(path);
      if (!app.vault.getAbstractFileByPath(path)) return null;
      throw e;
    }
  }

  async function snapshot() {
    const files = app.vault.getMarkdownFiles().filter(f => allowPath(f.path, sections));
    const records = (await mapBatches(files, readInfo)).filter(Boolean);
    const notes = new Map(records.map(r => [r.path, r]));
    if (!notes.size) throw new Error('There are no atlas notes in this vault yet.');
    for (const path of content.keys()) if (!notes.has(path)) content.delete(path);
    const current = new Map(), unassigned = new Set(notes.keys());
    function assign(before, after) {
      if (current.has(before) || !unassigned.delete(after)) return;
      current.set(before, after);
    }
    for (const [old, path] of moved) assign(old, path);
    for (const path of seedPaths) assign(path, path);
    for (const key of ['identity', 'digest', 'basename']) {
      const prev = seedPaths.filter(p => !current.has(p));
      if (!prev.length || !unassigned.size) break;
      const oldValue = p => key === 'basename' ? stem(p).toLowerCase() : info[p]?.[key];
      const newValue = p => key === 'basename' ? stem(p).toLowerCase() : notes.get(p)?.[key];
      for (const [before, after] of uniquePairs(prev, unassigned, oldValue, newValue)) {
        assign(before, after);
        // Remember a reconstructed move across subsequent edits in this session.
        if (before !== after) moved.set(before, after);
      }
    }
    const nodes = [], byPath = new Map();
    function add(path, oldPath) {
      const note = notes.get(path), prev = seedMap.get(oldPath), former = info[oldPath];
      const unchanged = Boolean(prev && former && former.digest === note.digest);
      let title = note.heading, summary = note.summary;
      if (prev) {
        if (unchanged || !former || prev.title !== former.heading) title = prev.title;
        if (oldPath !== path && title === stem(oldPath)) title = stem(path);
        if (unchanged && !sensitiveText.test(prev.summary || '')) summary = prev.summary || summary;
      }
      const keepGroup = prev && (prev.hub || prev.group < 0 || parentOf(oldPath) === parentOf(path));
      const group = keepGroup ? prev.group : branch(path);
      const id = nodes.length;
      nodes.push({id, title, summary, file:encodePath(path), path, group, hub:false});
      byPath.set(path,id);
    }
    for (const path of seedPaths) if (current.has(path)) add(current.get(path), path);
    for (const path of [...unassigned].sort()) add(path, null);
    if (!nodes.some(n => n.group < 0)) {
      const home = nodes.find(n => n.path === 'HOME.md') || nodes[0];
      home.group = -1;
    }

    const groups = [], hubs = [], remap = new Map();
    for (let g=0; g<seed.groups.length; g++) {
      const path = current.get(seedPaths[seed.hubs[g]]);
      const hub = path && nodes[byPath.get(path)];
      const choice = hub?.group === g ? hub : nodes.find(n => n.group === g);
      if (!choice) continue;
      remap.set(g,groups.length); groups.push({...seed.groups[g]}); hubs.push(choice.id); choice.hub = true;
    }
    for (const n of nodes) if (n.group >= 0) n.group = remap.get(n.group);

    const edges = [], seen = new Set();
    function link(source, dest) {
      const a=byPath.get(source), b=byPath.get(dest);
      if (a === undefined || b === undefined || a === b) return;
      const first=Math.min(a,b), last=Math.max(a,b), key=first+'/'+last;
      if (!seen.has(key)) { seen.add(key); edges.push([first,last]); }
    }
    for (const [from,to] of seed.atlasRefresh?.curated || []) link(current.get(from),current.get(to));
    const resolved = app.metadataCache.resolvedLinks || {};
    for (const file of files) {
      if (!byPath.has(file.path)) continue;
      const outgoing = resolved[file.path];
      if (outgoing) {
        for (const [target,count] of Object.entries(outgoing)) if (count > 0) link(file.path,target);
      } else {
        const cache = app.metadataCache.getFileCache(file);
        for (const ref of [...(cache?.links || []), ...(cache?.embeds || []), ...(cache?.frontmatterLinks || [])]) {
          const target = app.metadataCache.getFirstLinkpathDest(ref.link.split('#')[0],file.path);
          if (target) link(file.path,target.path);
        }
      }
    }
    edges.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
    return {nodes,edges,groups,hubs};
  }

  return {snapshot, rename, invalidate, remove};
}

module.exports = {createAtlasStore};
