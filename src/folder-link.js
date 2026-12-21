// MHUB folder link (Chrome/Edge): connects the app to a folder on this computer.
// - inbox/*.json  : items Claude (or anything else) drops in; the app imports them, then moves them to inbox/imported/
// - mhub-data.json: the app keeps a fresh copy of your mistakes, scores, topics, plan and deck stats here
(function () {
  if (!('showDirectoryPicker' in window)) return; // Safari/Firefox: feature hidden
  const DBN = 'mhub-folder', ST = 'h', KEY = 'dir';
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const getH = async () => { const d = await idb(); return new Promise(res => { const t = d.transaction(ST).objectStore(ST).get(KEY); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }); };
  const setH = async h => { const d = await idb(); return new Promise(res => { const t = d.transaction(ST, 'readwrite'); h ? t.objectStore(ST).put(h, KEY) : t.objectStore(ST).delete(KEY); t.oncomplete = res; }); };
  let dir = null, busy = false, lastRun = 0, lastMsg = '';
  const base = 'data/users/local';
  const $ = id => document.getElementById(id);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const toast = m => { const t = $('toast'); if (t) { t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3200); } };
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

  async function db() { return window.claude.use('db'); }
  // screenshots referenced by inbox items: read from inbox/, store in the app, then move into shots/
  let shotCache = {}, shotFiles = new Set();
  async function takeShots(list) {
    if (!Array.isArray(list) || !window.MHUB_SHOTS) return [];
    const inbox = await dir.getDirectoryHandle('inbox', { create: true }), out = [];
    for (const raw of list) {
      const o = typeof raw === 'string' ? { file: raw } : (raw || {}); const name = String(o.file || '').split('/').pop();
      if (!name || !/\.(png|jpe?g|gif|webp|heic)$/i.test(name)) continue;
      const kind = ['passage', 'markup', 'mymarkup'].includes(o.kind) ? o.kind : 'question';
      try {
        if (!shotCache[name]) { let fh; try { fh = await inbox.getFileHandle(name); } catch (e) { const sd = await dir.getDirectoryHandle('shots', { create: true }); fh = await sd.getFileHandle(name); } shotCache[name] = await window.MHUB_SHOTS.put(await fh.getFile(), name); shotFiles.add(name); }
        out.push({ id: shotCache[name], kind });
      } catch (e) {}
    }
    return out;
  }
  async function moveShots() {
    if (!shotFiles.size) return;
    const inbox = await dir.getDirectoryHandle('inbox', { create: true }), sd = await dir.getDirectoryHandle('shots', { create: true });
    for (const name of shotFiles) { try { const f = await (await inbox.getFileHandle(name)).getFile(); const w = await (await sd.getFileHandle(name, { create: true })).createWritable(); await w.write(f); await w.close(); await inbox.removeEntry(name); } catch (e) {} }
    shotFiles = new Set();
  }
  async function importItem(d, it) {
    const t = it && it.type;
    if (t === 'mistake' && it.data && it.data.lesson) { const x = { date: new Date().toISOString(), loggedBy: 'claude', ...it.data }; if (x.shots) x.shots = await takeShots(x.shots); await d.collection(base + '/hub/mistakes').doc('f' + uid()).set(x); return 'mistake'; }
    if (t === 'update' && it.id && it.data) {
      const ref = d.doc(base + '/hub/mistakes/' + String(it.id)), cur = await ref.get(); if (!cur.exists) return null;
      const patch = {};
      ['block', 'passage', 'exam', 'qnum', 'thoughtProcess', 'markupNotes', 'myRead', 'approach', 'heuristic', 'trapName', 'lesson', 'sentence'].forEach(k => { if (it.data[k] != null) patch[k] = String(it.data[k]); });
      if (it.data.shots) { const add = await takeShots(it.data.shots); const prev = Array.isArray(cur.data().shots) ? cur.data().shots : []; if (add.length) patch.shots = it.data.replaceShots ? add : prev.concat(add); }
      if (!Object.keys(patch).length) return null;
      await ref.update(patch); return 'update';
    }
    if (t === 'score' && it.data) { const x = it.data; if (['cp', 'cars', 'bb', 'ps'].every(k => +x[k] >= 118 && +x[k] <= 132)) { await d.collection(base + '/hub/scores').doc('s' + uid()).set({ date: new Date().toISOString().slice(0, 10), source: 'aamc', ...x, cp: +x.cp, cars: +x.cars, bb: +x.bb, ps: +x.ps }); return 'score'; } return null; }
    if (t === 'cards' && Array.isArray(it.cards) && it.cards.length) {
      const deck = it.deck || 'From Claude', now = Date.now(), cards = {};
      it.cards.filter(c => c && c.front && c.back).slice(0, 150).forEach(c => { cards['c' + uid() + Math.random().toString(36).slice(2, 4)] = { front: String(c.front), back: String(c.back), topic: c.topic ? slug(c.topic) : '', src: 'claude', ease: 2.5, ivl: 0, due: 0, reps: 0, lapses: 0, created: now }; });
      await d.collection(base + '/hub/cardsets').doc('d' + uid()).set({ deck, cards, created: now }); return 'cards';
    }
    if (t === 'topic' && it.name) { const id = slug(it.name), ref = d.doc(base + '/hub/topics/' + id), cur = await ref.get(); const patch = {}; if (it.mastery != null) patch.mastery = Math.max(0, Math.min(4, +it.mastery)); if (it.notes != null) patch.notes = String(it.notes); if (cur.exists) await ref.update(patch); else await ref.set(patch); return 'topic'; }
    if (t === 'settings' && it.data) { const ref = d.doc(base + '/settings'), cur = await ref.get(); const allowed = {}; ['testDate', 'target', 'hours', 'newPerDay', 'planText'].forEach(k => { if (it.data[k] != null) allowed[k] = it.data[k]; }); if (cur.exists) await ref.update(allowed); else await ref.set(allowed); return 'settings'; }
    return null;
  }
  async function runInbox(d) {
    let inbox; try { inbox = await dir.getDirectoryHandle('inbox', { create: true }); } catch (e) { return 0; }
    const done = await inbox.getDirectoryHandle('imported', { create: true });
    let n = 0;
    for await (const [name, h] of inbox.entries()) {
      if (h.kind !== 'file' || !/\.json$/i.test(name)) continue;
      const text = await (await h.getFile()).text();
      let items; try { const j = JSON.parse(text); items = Array.isArray(j) ? j : [j]; } catch (e) { continue; }
      shotCache = {};
      for (const it of items) { try { if (await importItem(d, it)) n++; } catch (e) {} }
      await moveShots();
      const copy = await done.getFileHandle(name, { create: true }); const w = await copy.createWritable(); await w.write(text); await w.close();
      await inbox.removeEntry(name);
    }
    return n;
  }
  async function writeExport() {
    const L = window.MHUB_LOCAL; if (!L) return;
    const docs = L.allDocs().filter(x => !x.deleted), pick = seg => docs.filter(x => x.path.includes('/hub/' + seg + '/')).map(x => ({ _id: x.path.split('/').pop(), ...x.data }));
    const sets = docs.filter(x => x.path.includes('/hub/cardsets/')), decks = {};
    sets.forEach(s => { const d = s.data.deck || 'My cards', cs = Object.values(s.data.cards || {}); const v = decks[d] = decks[d] || { cards: 0, due: 0, new: 0 }; cs.forEach(c => { v.cards++; if (!c.reps && !c.lapses && !c.due) v.new++; else if ((+c.due || 0) <= Date.now()) v.due++; }); });
    const settings = (docs.find(x => /\/settings$/.test(x.path)) || {}).data || {};
    const topics = {}; docs.filter(x => x.path.includes('/hub/topics/')).forEach(x => { topics[x.path.split('/').pop()] = x.data; });
    const out = { app: 'MHUB', exported: new Date().toISOString(), note: 'Written by the MHUB app. To add items, drop JSON files into the inbox folder (see README.txt).', settings, mistakes: pick('mistakes'), scores: pick('scores'), practice: pick('practice'), topics, decks };
    const fh = await dir.getFileHandle('mhub-data.json', { create: true }); const w = await fh.createWritable(); await w.write(JSON.stringify(out, null, 1)); await w.close();
  }
  async function writeReadme() {
    try { await dir.getFileHandle('README.txt'); return; } catch (e) {}
    const fh = await dir.getFileHandle('README.txt', { create: true }), w = await fh.createWritable();
    await w.write(`MHUB folder\n\nmhub-data.json  Fresh copy of your MHUB data, rewritten by the app.\ninbox/          Drop .json files here; MHUB imports them when it's open or next opened, then moves them to inbox/imported/.\n\nInbox item shapes (one object or an array):\n{"type":"mistake","data":{"section":"cp|cars|bb|ps","source":"aamc|uworld|jw|mhub|other","exam":"","qnum":"","subtopic":"Kaplan chapter","passageType":"","rootCause":"","missType":"scope|trap|misread|timing|other","confidence":"confident-wrong","trapName":"","sentence":"","lesson":"(required)","heuristic":"","approach":"","thoughtProcess":"","block":"UWorld 28","passage":"P3","markupNotes":"","myRead":"","shots":[{"file":"uw28-p3-passage.png","kind":"passage"},{"file":"uw28-p3-marked.png","kind":"markup"},{"file":"uw28-p3-q14.png","kind":"question"}]}}\n{"type":"update","id":"<_id from mhub-data.json>","data":{"block":"","passage":"P3","markupNotes":"","myRead":"","shots":[{"file":"...png","kind":"question"}]}}  (adds to an existing miss; shots are appended)\n(Put screenshot files in inbox/ next to the .json. Block defaults to exam; passage "" = standalone. Shot kinds: passage, markup (Claude highlights), mymarkup, question. Passage-level items (passage/markup shots, markupNotes, myRead) only need to be on one miss per passage. Imported screenshots move to shots/.)\n{"type":"score","data":{"label":"AAMC FL 2","date":"YYYY-MM-DD","source":"aamc","cp":127,"cars":126,"bb":128,"ps":129}}\n{"type":"cards","deck":"From Claude","cards":[{"front":"","back":"","topic":"Biochem 2 - Enzymes"}]}\n{"type":"topic","name":"Biochem 2 - Enzymes","mastery":2,"notes":""}\n{"type":"settings","data":{"testDate":"2027-02-12","target":520,"hours":30}}\n`);
    await w.close();
  }
  async function run(force) {
    if (!dir || busy || (!force && Date.now() - lastRun < 20000)) return;
    busy = true; lastRun = Date.now();
    try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') { lastMsg = 'needs-permission'; render(); return; }
      const d = await db(); const n = await runInbox(d);
      await writeReadme(); await writeExport();
      lastMsg = 'ok:' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (n) toast(`Imported ${n} item${n > 1 ? 's' : ''} from your MHUB folder`);
    } catch (e) { lastMsg = 'err:' + (e.message || e); }
    finally { busy = false; render(); }
  }
  function render() {
    const host = $('bk-status'); if (!host) return;
    let box = $('folder-link'); if (!box) { box = document.createElement('div'); box.id = 'folder-link'; box.className = 'full'; box.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:12px;margin-top:4px'; host.after(box); }
    const status = !dir ? 'Link a folder so Claude can add mistakes, scores and cards straight into this app.' : lastMsg === 'needs-permission' ? `Linked to “${dir.name}”. Click Reconnect to let MHUB use it again.` : lastMsg.startsWith('err:') ? `Folder sync problem: ${lastMsg.slice(4)}` : `Linked to folder “${dir.name}”${lastMsg.startsWith('ok:') ? ' · synced ' + lastMsg.slice(3) : ''}`;
    box.innerHTML = `<span style="font-size:13px;font-weight:600">Folder link</span><span class="hint" style="flex:1;min-width:12rem">${status.replace(/</g, '&lt;')}</span>` +
      (!dir ? '<button class="btn ghost sm" type="button" id="fl-link">Link a folder</button>' : (lastMsg === 'needs-permission' ? '<button class="btn sm" type="button" id="fl-perm">Reconnect</button>' : '<button class="btn ghost sm" type="button" id="fl-now">Sync folder now</button>') + '<button class="icon-btn" type="button" id="fl-unlink">Unlink</button>');
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener('click', f); };
    on('fl-link', async () => { try { const h = await window.showDirectoryPicker({ id: 'mhub', mode: 'readwrite', startIn: 'documents' }); dir = h; await setH(h); lastMsg = ''; run(true); } catch (e) { /* cancelled */ } });
    on('fl-perm', async () => { if ((await dir.requestPermission({ mode: 'readwrite' })) === 'granted') { lastMsg = ''; run(true); } });
    on('fl-now', () => run(true));
    on('fl-unlink', async () => { dir = null; await setH(null); lastMsg = ''; render(); });
  }
  async function start() {
    try { dir = await getH(); } catch (e) { dir = null; }
    render(); run(true);
    window.addEventListener('focus', () => run(false));
    setInterval(() => { if (document.visibilityState === 'visible') run(false); }, 60000);
    let t; const L = window.MHUB_LOCAL; if (L && L.onWrite) L.onWrite(() => { clearTimeout(t); t = setTimeout(async () => { if (dir && (await dir.queryPermission({ mode: 'readwrite' })) === 'granted') writeExport().catch(() => {}); }, 3000); });
    // re-place the panel whenever the Plan tab re-renders
    new MutationObserver(() => { if ($('bk-status') && !$('folder-link')) render(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 300)); else setTimeout(start, 300);
})();
