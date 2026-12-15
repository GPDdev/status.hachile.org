"use strict";

const byId = id => document.getElementById(id);
const catalog = [...document.querySelectorAll(".branch-sites .site-link")].map(link => ({
  name: link.querySelector(".site-name").firstChild.textContent.trim(),
  url: link.href,
  folded: Boolean(link.closest("[data-cloudsdale]"))
}));
const foldedUrls = new Set(catalog.filter(site => site.folded).map(site => site.url));
const formatTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});
const statusLabels = { up: "可访问", down: "异常", unknown: "待检查" };
const statusRank = { down: 0, unknown: 1, up: 2 };
const staleAfterMs = 60 * 60 * 1000;
let snapshot = null;
let rows = [];
let fetching = false;
let renderedSnapshot;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function validDate(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function timeElement(value) {
  if (!validDate(value)) return document.createTextNode("暂无时间");
  const node = element("time", formatTime.format(new Date(value)));
  node.dateTime = value;
  return node;
}

function signal(text, tone) {
  const node = element("span", text, "site-signal");
  node.dataset.tone = tone;
  return node;
}

const iconPaths = {
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1Z',
  chat: 'M20.5 11a8.5 8.5 0 0 1-12 7.8L3 21l1.75-5.4A8.5 8.5 0 1 1 20.5 11ZM8 11h.1m3.9 0h.1m3.9 0h.1',
  lab: 'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',
  train: 'M8 3h8q4 0 4 4v8q0 3-3 3H7q-3 0-3-3V7q0-4 4-4ZM4 11h16M12 3v8M8 14.5h.1m7.9 0h.1M9 18l-3 3m9-3 3 3',
  file: 'M6 3h8l5 5v13H5V3h1Zm7 0v6h6M9 13h6m-6 4h5',
  book: 'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  terminal: 'm5 7 5 5-5 5m8 0h6M3 3h18v18H3Z',
  users: 'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-1a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v1M18 5q5 3 0 6m2 4q3 1 3 5',
  mail: 'M3 5h18v14H3ZM3 6l9 7 9-7',
  chart: 'M3 20h18M6 16v-5m6 5V4m6 12V8',
  photo: 'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M17 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  calendar: 'M3 6h18v15H3ZM3 10h18M8 3v5m8-5v5M8 14h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1',
  grid: 'M4 4h6v6H4Zm10 0h6v6h-6ZM4 14h6v6H4Zm10 0h6v6h-6Z'
};
const siteIcons = {
  hachile: 'globe', home: 'home', chat: 'chat', 1: 'lab', 2: 'train', cv: 'file', research: 'book',
  blog: 'book', news: 'file', dev: 'code', terminal: 'terminal', gallery: 'photo', status: 'chart',
  site: 'globe', mail: 'mail', groups: 'users', team: 'users', bot: 'chat', events: 'calendar',
  tjwild: 'book', room: 'calendar', tj: 'file', bronymap: 'globe', relay: 'users', old: 'book',
  campus: 'globe', club: 'users', opp: 'file', lost: 'chat'
};

function siteIcon(host) {
  const kind = siteIcons[host.split('.')[0]] || 'grid';
  const holder = element('span', '', 'site-icon');
  holder.dataset.kind = kind;
  // Paths are static artwork, never data from the monitor.
  holder.innerHTML = `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${iconPaths[kind]}"/></svg>`;
  return holder;
}

let checks = [];
function historyButton(site) {
  const button = element('button', '', 'check-bars');
  button.type = 'button';
  button.setAttribute('aria-label', '查看 ' + site.name + ' 的检查记录');
  button.setAttribute('aria-haspopup', 'dialog');
  for (let i = checks.length - 24; i < checks.length; i++) {
    const check = checks[i];
    const result = check?.results[site.url];
    const bar = element('span');
    bar.dataset.tone = result || 'unknown';
    if (check) bar.title = formatTime.format(new Date(check.checkedAt)) + ' ' + (statusLabels[result] || '无记录');
    button.append(bar);
  }
  button.addEventListener('click', () => showHistory(site));
  return button;
}

function showHistory(site) {
  const dialog = byId('history-dialog');
  const list = dialog.querySelector('ul');
  list.replaceChildren();
  byId('history-title').textContent = site.name;
  if (checks.length < 2) dialog.querySelector('p').textContent = '历史数据暂未齐全，以下为已获取的记录（北京时间）。';
  else dialog.querySelector('p').textContent = '最近 ' + checks.length + ' 次检查，按北京时间从新到旧排列。';
  for (const check of [...checks].reverse()) {
    const status = check.results[site.url];
    const item = element('li');
    item.append(timeElement(check.checkedAt), signal(statusLabels[status] || '无记录', status || 'unknown'));
    list.append(item);
  }
  if (!checks.length) list.append(element('li', '暂无检查记录'));
  dialog.showModal();
  list.scrollTop = 0;
}

// Filter and count individual monitoring targets before grouping their presentation.
function renderFolded(body, matches) {
  const cell = body.insertRow().insertCell();
  cell.colSpan = 5;
  const summary = element("div", "", "folded-summary");
  summary.append(element("strong", `${matches.length} 个站点已折叠`));
  for (const key of ["down", "unknown", "up"]) {
    const count = matches.filter(site => site.status === key).length;
    if (count) summary.append(signal(`${count} 个${statusLabels[key]}`, key));
  }
  const link = element("a", "前往 Cloudsdale 查看");
  link.href = "https://cloudsdale.hachile.org/sites/";
  summary.append(link);
  cell.append(summary);
}

function renderRows() {
  const filter = byId('site-filter').value;
  const search = byId('site-search').value.trim().toLowerCase();
  const visible = rows.filter(site => (filter === 'all' || site.status === filter) &&
    (site.name.toLowerCase().includes(search) || site.url.toLowerCase().includes(search)));
  byId('result-count').textContent = visible.length;
  const body = byId('check-list');
  body.replaceChildren();
  const folded = visible.filter(site => site.folded);
  for (const site of visible) {
    if (site.folded) {
      if (site === folded[0]) renderFolded(body, folded);
      continue;
    }
    const row = body.insertRow();
    const link = element('a', '', 'check-site');
    link.href = site.url;
    const host = new URL(site.url).hostname;
    const identity = element('span', '', 'site-label');
    identity.append(element('strong', site.name), element('span', host, 'check-domain'));
    link.append(siteIcon(host), identity);
    row.insertCell().append(link);
    const result = row.insertCell();
    result.append(signal(statusLabels[site.status], site.status));
    if (site.status === 'down') {
      const reason = site.detail || (site.httpStatus ? 'HTTP ' + site.httpStatus : '请求失败');
      result.append(element('small', reason, 'signal-detail'));
    }
    row.insertCell().append(historyButton(site));
    const checked = row.insertCell();
    if (site.checkedAt) {
      const time = timeElement(site.checkedAt);
      time.title = time.textContent + ' 北京时间';
      const clock = time.textContent.match(/\d{2}:\d{2}:\d{2}$/);
      if (clock) time.replaceChildren(element('span', time.textContent.slice(0, clock.index).trim()), clock[0]);
      checked.append(time);
    } else checked.textContent = '—';
    const visit = element('a', '', 'visit');
    visit.href = site.url;
    visit.setAttribute('aria-label', '访问 ' + site.name);
    visit.tabIndex = -1;
    visit.append(document.querySelector('.portal-link .icon').cloneNode(true));
    row.insertCell().append(visit);
  }
  if (!visible.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = search ? '找不到匹配的站点。' : '当前没有符合筛选条件的站点。';
    const clear = element('button', '显示全部站点', 'reset-filter');
    clear.onclick = () => setFilter('all');
    cell.append(clear);
  }
}

function setFilter(value) {
  byId('site-filter').value = value;
  byId('site-search').value = '';
  renderRows();
}

function renderSummary(error) {
  const counts = { up: 0, down: 0, unknown: 0 };
  for (const site of rows) counts[site.status]++;
  for (const [key, count] of Object.entries(counts)) byId(key + "-count").textContent = count;
  const hasSample = validDate(snapshot?.checkedAt);
  const stale = hasSample && Date.now() - Date.parse(snapshot.checkedAt) > staleAfterMs;
  let text = "等待首次检查";
  let tone = "unknown";
  if (!hasSample && error) {
    text = "暂时无法读取检查数据";
  } else if (hasSample && stale) {
    text = "检查数据已过期";
    tone = "stale";
  } else if (counts.down) {
    text = `最近检查发现 ${counts.down} 个站点异常`;
    tone = "down";
  } else if (hasSample && counts.unknown) {
    text = `有 ${counts.unknown} 个站点待检查`;
  } else if (hasSample && counts.up) {
    text = "所有站点均可访问";
    tone = "up";
  }
  const headline = byId("snapshot-state");
  document.querySelector('.overview-banner').dataset.tone = tone;
  headline.dataset.tone = tone;
  if (headline.textContent !== text) headline.textContent = text;
  byId("latest-check").replaceChildren(timeElement(snapshot?.checkedAt));
  const note = byId("snapshot-note");
  let explanation = "";
  if (stale) explanation = "超过一小时未收到新记录，以下为上次检查结果。";
  else if (error && hasSample) explanation = "暂时无法刷新，以下为最近成功读取的结果。";
  else if (error) explanation = "页面稍后会自动重试。";
  note.textContent = explanation;
  note.hidden = !explanation;
}

function incidentList(incidents) {
  const list = element("ul", "", "incident-list");
  for (const incident of incidents) {
    const item = element("li", "", "incident-item");
    const heading = element("div", "", "incident-head");
    const folded = foldedUrls.has(incident.url);
    heading.append(element("strong", folded ? "已折叠站点" : incident.name, "incident-name"));
    const resolved = validDate(incident.resolvedAt);
    heading.append(signal(resolved ? "已恢复" : "尚无恢复记录", resolved ? "up" : "down"));
    const times = element("p", "", "incident-times");
    const started = element("span", "首次发现");
    started.append(timeElement(incident.startedAt));
    times.append(started);
    if (resolved) {
      const ended = element("span", "恢复于");
      ended.append(timeElement(incident.resolvedAt));
      times.append(ended);
    }
    item.append(heading, times);
    if (!folded && incident.detail) item.append(element("p", incident.detail, "incident-detail"));
    list.append(item);
  }
  return list;
}

function renderIncidents(error) {
  const log = byId("incident-log");
  const wasOpen = log.querySelector("details")?.open ?? true;
  const items = [...(snapshot?.incidents || [])].sort((a, b) =>
    Date.parse(b.resolvedAt || b.startedAt) - Date.parse(a.resolvedAt || a.startedAt)
  );
  const open = items.filter(item => !item.resolvedAt);
  const closed = items.filter(item => item.resolvedAt);
  const content = document.createDocumentFragment();
  if (open.length) content.append(incidentList(open));
  else {
    let message = "当前没有未恢复的故障。";
    if (!snapshot?.checkedAt) message = error ? "暂时无法读取故障记录。" : "首次检查完成后会在这里记录故障。";
    else if (!items.length) message = "监测开始以来尚无故障记录。";
    content.append(element("p", message, "data-note"));
  }
  if (closed.length) {
    const archive = element("details", "", "incident-archive");
    archive.open = wasOpen;
    archive.append(element("summary", `已恢复的故障（${closed.length}）`), incidentList(closed));
    content.append(archive);
  }
  log.replaceChildren(content);
}

function render(error = false) {
  if (renderedSnapshot === snapshot) {
    renderSummary(error);
    if (!snapshot) renderIncidents(error);
    return;
  }
  const samples = new Map((snapshot?.sites || []).map(site => [site.url, site]));
  rows = catalog.map(site => {
    const sample = samples.get(site.url);
    if (!sample || !validDate(sample.checkedAt) || !["up", "down"].includes(sample.status)) {
      return { ...site, status: "unknown" };
    }
    return { ...sample, ...site };
  }).sort((a, b) => statusRank[a.status] - statusRank[b.status]);
  renderSummary(error);
  renderRows();
  renderIncidents(error);
  renderedSnapshot = snapshot;
}

async function readJSON(path, signal) {
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Snapshot unavailable');
  return response.json();
}

function mergeHistory(data) {
  if (!snapshot?.checkedAt) return [];
  const earlier = Array.isArray(data?.checks) ? data.checks.filter(check =>
    validDate(check?.checkedAt) && check.results && Date.parse(check.checkedAt) < Date.parse(snapshot.checkedAt)) : [];
  const current = { checkedAt: snapshot.checkedAt, results: Object.fromEntries(
    snapshot.sites.filter(site => validDate(site.checkedAt)).map(site => [site.url, site.status])) };
  return [...earlier.slice(-23), current];
}

async function refresh(manual = false) {
  if (fetching) return;
  fetching = true;
  const button = byId('refresh');
  const label = button.querySelector('span');
  button.disabled = true;
  if (manual) label.textContent = '更新中';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const [next, historyData] = await Promise.all([
      readJSON('./data/status.json', controller.signal),
      readJSON('./data/history.json', controller.signal).catch(() => null)
    ]);
    if (next?.schemaVersion !== 1 || !(next.checkedAt === null || validDate(next.checkedAt))
      || !Array.isArray(next.sites) || !next.sites.every(site => site && typeof site.url === 'string')
      || !Array.isArray(next.incidents) || !next.incidents.every(incident =>
        incident && typeof incident.name === 'string' && validDate(incident.startedAt)
        && (incident.resolvedAt === null || validDate(incident.resolvedAt))
      )) throw new Error('Invalid snapshot');
    if (snapshot?.checkedAt && (!next.checkedAt || Date.parse(next.checkedAt) < Date.parse(snapshot.checkedAt))) {
      throw new Error('Older snapshot');
    }
    const changed = next.checkedAt !== snapshot?.checkedAt;
    if (changed) snapshot = next;
    const nextChecks = mergeHistory(historyData || { checks });
    if (changed || nextChecks.length !== checks.length) {
      checks = nextChecks;
      renderedSnapshot = undefined;
    }
    render();
    if (manual) label.textContent = changed ? '已更新' : '已是最新';
  } catch {
    render(true);
    if (manual) label.textContent = '刷新失败';
  } finally {
    clearTimeout(timeout);
    button.disabled = false;
    fetching = false;
    if (manual) setTimeout(() => { if (!fetching) label.textContent = '刷新'; }, 2000);
  }
}

function navigate() {
  const target = document.getElementById(location.hash.slice(1));
  if (target === byId('main') && document.querySelector('.pages [aria-current]')) {
    target.focus();
    window.scrollTo(0, 0);
    return;
  }
  const panel = target?.closest('main > section') || byId('overview');
  for (const section of document.querySelectorAll('main > section')) section.hidden = section !== panel;
  for (const link of document.querySelectorAll('.pages a')) {
    if (link.hash === '#' + panel.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (target && target !== panel && panel.contains(target)) target.scrollIntoView();
  else window.scrollTo(0, 0);
}

const help = document.querySelector('.help');
function showLegend(open) {
  help.setAttribute('aria-expanded', String(open));
  byId('legend').hidden = !open;
}
help.addEventListener('click', () => showLegend(byId('legend').hidden));
document.addEventListener('click', event => {
  if (!event.target.closest('.history-column')) showLegend(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') showLegend(false);
});
for (const link of document.querySelectorAll('[data-filter]')) {
  link.onclick = () => setFilter(link.dataset.filter);
}
byId('refresh').hidden = false;
byId('refresh').onclick = () => refresh(true);
document.querySelector('.filters').hidden = false;
byId('site-filter').addEventListener('change', renderRows);
byId('site-search').addEventListener('input', renderRows);
window.addEventListener('hashchange', navigate);
navigate();
render();
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
