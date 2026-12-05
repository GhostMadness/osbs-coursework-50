const el = id => document.getElementById(id);
let selected = location.hash.slice(1);
const states = { queued: 'в очереди', running: 'выполняется', succeeded: 'готово', failed: 'ошибка' };
async function api(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.message || 'Ошибка HTTP ' + res.status);
  }
  return res.json();
}
function select(id) {
  selected = id;
  history.replaceState(null, '', '#' + id);
}
el('jobs').onchange = e => { select(e.target.value); refresh(); };
el('send').onsubmit = async e => {
  e.preventDefault();
  const button = e.target.querySelector('button');
  button.disabled = true;
  try {
    const form = new FormData();
    for (const file of el('files').files) form.append('files', file);
    form.append('params', JSON.stringify({ packages: Number(el('count').value) }));
    const job = await api('/api/jobs', { method: 'POST', body: form });
    select(job.id);
    el('notice').textContent = 'Принято задание ' + job.id;
    await refresh();
  } catch (error) { el('notice').textContent = error.message; }
  finally { button.disabled = false; }
};
let revision = 0;
async function refresh() {
  const current = ++revision;
  try {
    const { jobs } = await api('/api/jobs');
    if (current !== revision) return;
    if (!selected && jobs.length) select(jobs[0].id);
    const options = jobs.map(j => new Option(j.id + ' — ' + states[j.state], j.id));
    if (selected && !jobs.some(j => j.id === selected)) options.unshift(new Option(selected, selected));
    el('jobs').replaceChildren(...options);
    el('jobs').value = selected;
    if (!selected) { el('details').textContent = 'Пока нет заданий'; return; }
    const j = await api('/api/jobs/' + encodeURIComponent(selected));
    if (current !== revision) return;
    el('details').textContent = [j.id, states[j.state], 'Пакетов: ' + j.params.packages,
      'Входы: ' + j.inputs.map(f => f.name + ' (' + f.size + ' Б)').join(', '),
      'Создано (UTC): ' + j.createdAt, 'Начато (UTC): ' + (j.startedAt || '—'),
      'Завершено (UTC): ' + (j.finishedAt || '—'), j.error && j.error.code + ': ' + j.error.message]
      .filter(Boolean).join('\n');
    el('results').replaceChildren(...j.results.map(item => {
      const link = document.createElement('a'), li = document.createElement('li');
      link.href = item.url; link.textContent = item.name + ' (' + item.size + ' Б)';
      li.append(link); return li;
    }));
  } catch (error) { if (current === revision) { el('results').replaceChildren(); el('details').textContent = error.message; } }
}
async function poll() { await refresh(); setTimeout(poll, 2000); }
poll();
