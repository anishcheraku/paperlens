'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const format = n => n.toLocaleString('en-US');
const labels = {bm25: 'BM25', tfidf: 'TF-IDF'};
const perPage = 10;
const savedKey = 'paperlens.saved.v1';

// All variable prose in HTML templates is escaped, including corpus fields.
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const word = /[\p{L}\p{N}]+/gu;
function highlighted(value, terms) {
  return value.split(/([\p{L}\p{N}]+)/u).map(part =>
    terms.includes(part.toLowerCase()) ? `<mark>${escapeText(part)}</mark>` : escapeText(part)
  ).join('');
}

function snippet(text, terms) {
  const length = 210;
  const clean = text.replace(/\s+/g,' ').trim();
  if (clean.length <= length) return clean;
  const found = Array.from(clean.matchAll(word)).find(m => terms.includes(m[0].toLowerCase()));
  const target = Math.min(Math.max(0,(found?.index || 0) - 55), clean.length-length);
  const start = target ? clean.lastIndexOf(' ',target) + 1 : 0;
  const end = clean.indexOf(' ',start+length);
  return (start ? '…' : '') + clean.slice(start, end < 0 ? undefined : end) + (end < 0 ? '' : '…');
}

let index, documents;
let model = 'bm25', query = $('#query').value, results = [], terms = [], page = 1;
let evaluation, replay, testPage = 1;
let saved = new Set(), persistent = true;

function readSaved() {
  try {
    const ids = JSON.parse(localStorage.getItem(savedKey) || '[]');
    saved = new Set(ids.filter(id => documents.has(id)));
  } catch { persistent = false; }
}

function toggleSave(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  try { localStorage.setItem(savedKey, JSON.stringify([...saved])); }
  catch { persistent = false; }
  $('#count').textContent = saved.size;
  for (const button of $$('[data-save]')) {
    if (button.dataset.save === id) {
      button.textContent = saved.has(id) ? 'Remove from saved' : 'Save paper';
    }
  }
  if (!$('#saved').hidden) showSaved();
}

function saveButton(id) {
  const text = saved.has(id) ? 'Remove from saved' : 'Save paper';
  return `<button data-save="${id}">${text}</button>`;
}

function paperRow(doc, rank, result) {
  const words = result ? terms : [];
  const score = result ? `${labels[model]} score ${result.score.toFixed(model === 'bm25' ? 2 : 4)} · ${result.matches} of ${words.length} ${words.length === 1 ? 'term' : 'terms'}` : '';
  const judged = result && replay?.relevant.includes(doc.id);
  return `<article>
    <span class="rank">${rank}.</span>
    <div class="paper">
      <h3><button data-open="${doc.id}">${highlighted(doc.title,words)}</button></h3>
      <p>${highlighted(snippet(doc.text,words),words)}</p>
      <div class="meta">
        <button data-open="${doc.id}">View abstract</button>
        ${saveButton(doc.id)}
        <span>${result ? score : 'Paper ' + doc.id}</span>
        ${judged ? '<strong class="judged">Labeled relevant</strong>' : ''}
      </div>
    </div>
  </article>`;
}

function bar(fraction) {
  return `<span class="bar" aria-hidden="true"><span style="width:${100*fraction}%"></span></span>`;
}

function paginate(target, count, current, onChange) {
  const total = Math.ceil(count / perPage);
  target.innerHTML = total <= 1 ? '' : `<div class="pager">
    <button ${current === 1 ? 'disabled' : ''}>Previous</button>
    <span>Page ${current} of ${total}</span>
    <button ${current === total ? 'disabled' : ''}>Next</button></div>`;
  target.querySelectorAll('button').forEach((el,i) => el.onclick = () => onChange(current + (i ? 1 : -1)));
}

function renderPage() {
  const start = (page-1)*perPage;
  $('#range').textContent = results.length > perPage
    ? `Showing ${start+1}–${Math.min(start+perPage,results.length)}` : '';
  $('#list').innerHTML = results.slice(start,start+perPage).map((r,i) => paperRow(r.doc,start+i+1,r)).join('') ||
    `<div class="empty"><h2>${terms.length ? 'No matching papers' : 'Enter a search term'}</h2>
    <p>${!terms.length ? 'Try a keyword from a title or abstract. Common words like “the” are skipped.' :
      $('#all').checked ? 'Turn off “Match all terms” or try fewer keywords.' :
      'Check the spelling or try a broader term. This collection only covers SciFact papers.'}</p></div>`;
  paginate($('#pages'), results.length, page, next => {
    page = next;
    renderPage();
    $('.results').scrollIntoView({block:'start'});
  });
}

function runSearch() {
  query = $('#query').value.trim();
  if (replay?.query !== query) replay = undefined;
  model = $('input[name="model"]:checked').value;
  terms = index.query(query).terms;
  results = index.search(query,model,$('#all').checked);
  page = 1;
  $('#resultHeading').textContent = `${format(results.length)} ${results.length === 1 ? 'result' : 'results'}`;
  const counts = terms.map(t => index.postings.get(t)?.hits.length || 0);
  const max = Math.max(1,...counts);
  $('#frequencies').innerHTML = terms.map((term,i) =>
    `<div class="frequency"><span>${escapeText(term)}</span>${bar(counts[i]/max)}<span>${format(counts[i])}</span></div>`
  ).join('') || '<p>No search terms.</p>';
  renderPage();
}

function showSaved() {
  $('#saveNote').textContent = persistent
    ? 'Papers are saved in this browser. The CSV includes each paper’s ID, title and abstract.'
    : 'Storage is unavailable. Export your reading list before closing this tab.';
  $('#export').disabled = !saved.size;
  $('#savedList').innerHTML = [...saved].reverse().map((id,i) => paperRow(documents.get(id),i+1)).join('') ||
    '<div class="empty"><h2>Your reading list is empty</h2><p>Choose “Save paper” under a <a href="#search">search result</a> to add it here.</p></div>';
}

function exportCSV() {
  const quote = field => '"' + field.replace(/^[\s]*[=+\-@]/,"'$&").replaceAll('"','""') + '"';
  const rows = [...saved].reverse().map(id => {
    const doc = documents.get(id);
    return [id,doc.title,doc.text].map(quote).join(',');
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFFid,title,abstract\r\n',rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  link.download = 'paperlens-saved.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
}

function dialog(label, markup) {
  $('#dialogLabel').textContent = label;
  $('#content').innerHTML = markup;
  $('#detail').showModal();
  $('#detail').scrollTop = 0;
}

function showPaper(id) {
  const doc = documents.get(id);
  const result = !$('#search').hidden && results.find(r => r.doc.id === id);
  let breakdown = '';
  if (result) {
    const parts = index.explain(query,model,result.i);
    breakdown = `<h3>Rank ${results.indexOf(result)+1} &nbsp;·&nbsp; ${labels[model]} score ${result.score.toFixed(4)}</h3>
      <table class="contributions" aria-label="Score by search term">
        <thead><tr><th>Term</th><th>Occurrences</th><th>Contribution</th></tr></thead>
        <tbody>${parts.map(part => `<tr>
          <td>${escapeText(part.term)}</td>
          <td>${part.count}</td>
          <td>${bar(part.contribution/result.score)}${part.contribution.toFixed(4)}</td>
        </tr>`).join('')}</tbody>
      </table>`;
  }
  dialog(`SciFact · Paper ${id}`,`<h2 id="detailTitle">${highlighted(doc.title,result?terms:[])}</h2>
    ${saveButton(id)}${breakdown}
    <h3>Abstract</h3><p>${highlighted(doc.text,result?terms:[])}</p>`);
}

function about() {
  dialog('About PaperLens',`<h2 id="detailTitle">How the search works</h2>
    <p>Search the titles and abstracts of ${format(PAPERS.length)} papers in SciFact. The collection is mostly biomedical. PaperLens retrieves documents and makes no judgment about the truth of a claim.</p>
    <h3>Search by keyword</h3>
    <p>Type a few terms and press Enter. Search ignores case, punctuation, duplicate terms and some common words. By default any term can match. “Match all terms” requires every remaining keyword, in any order.</p>
    <h3>Inspect a ranking</h3>
    <p>Select a title to see how much each matching word contributes. BM25 limits the effect of repeated words and accounts for document length. TF-IDF uses cosine similarity. Compare rank positions across methods because their score scales differ.</p>
    <h3>Data and privacy</h3>
    <p>Search runs in this tab. Saved paper IDs stay in browser storage when available. Test queries come from <a href="https://github.com/allenai/scifact" target="_blank" rel="noopener">SciFact</a> by Wadden et al. via <a href="https://github.com/beir-cellar/beir" target="_blank" rel="noopener">BEIR</a>. Claims and annotations use <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Abstracts come from S2ORC under <a href="https://opendatacommons.org/licenses/by/1-0/">ODC-By 1.0</a>.</p>`);
}

const measures = [
  ['ndcg', 'nDCG@10', 'Rewards relevant papers near the top of the list.'],
  ['recall', 'Recall@10', 'Fraction of relevant papers found in the top ten.'],
  ['rr', 'MRR@10', 'Reciprocal rank of the first relevant paper, or zero for a miss.']
];

function summaryTable() {
  const headings = measures.map(([,title]) => `<th scope="col">${title}</th>`).join('');
  const rows = evaluation.map(({model,averages}) => {
    const cells = measures.map(([key]) => `<td>${averages[key].toFixed(4)}</td>`).join('');
    return `<tr><th scope="row">${labels[model]}</th>${cells}</tr>`;
  });
  return `<table aria-label="Average scores across test queries">
    <thead><tr><th scope="col">Method</th>${headings}</tr></thead>
    <tbody>${rows.join('')}</tbody>
  </table>
  <details><summary>How are the scores calculated?</summary>
    ${measures.map(([,title,description])=>`<p><b>${title}</b> — ${description}</p>`).join('')}
  </details>`;
}

function benchmark() {
  if ($('#run').disabled) return;
  $('#status').textContent = 'Ranking all test queries with both methods…';
  $('#run').disabled = true;
  // Yield to the browser to paint the status before scoring.
  setTimeout(() => {
    try {
      evaluation = Object.keys(labels).map(m => PaperLens.evaluate(index,TEST_QUERIES,m));
      $('#status').textContent = `Averages over ${TEST_QUERIES.length} test queries on ${format(PAPERS.length)} SciFact papers. Both methods use any-term matching.`;
      $('#metrics').innerHTML = summaryTable();
      testPage = 1;
      renderTests();
    } catch (error) {
      $('#status').textContent = 'Evaluation failed. Reopen the complete project folder and try again.';
      console.error(error);
    } finally { $('#run').disabled = false; }
  }, 40);
}

function renderTests() {
  if (!evaluation) return;
  const shown = TEST_QUERIES.map((test,i) => ({
    test, ranks:evaluation.map(e => e.rows[i].rank ?? Infinity)
  })).filter(({ranks:[b,t]}) => {
    switch ($('#filter').value) {
      case 'bm25': return b<t;
      case 'tfidf': return t<b;
      case 'miss': return Math.min(b,t)>10;
      default: return true;
    }
  });
  const start = (testPage-1)*perPage;
  $('#rows').innerHTML = shown.slice(start,start+perPage).map(({test,ranks}) =>
    `<tr><td><button data-test="${test.id}">${escapeText(test.query)}</button></td>
    ${ranks.map((rank,i) => `<td class="${rank<ranks[1-i]?'best':''}">${Number.isFinite(rank)?rank:'—'}</td>`).join('')}</tr>`
  ).join('') || '<tr><td colspan="3">No queries match this filter.</td></tr>';
  paginate($('#testPages'),shown.length,testPage,next => {
    testPage = next;
    renderTests();
    $('.tablehead').scrollIntoView();
  });
}

function navigate() {
  const hash = location.hash.slice(1);
  const current = ['saved','benchmark'].includes(hash) ? hash : 'search';
  for (const link of $$('nav a')) {
    const active = current === link.dataset.page;
    $('#'+link.dataset.page).hidden = !active;
    if (active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if ($('#detail').open) $('#detail').close();
  if (current === 'saved') showSaved();
  if (current === 'benchmark' && !evaluation) benchmark();
  window.scrollTo(0,0);
}

function start() {
  index = new PaperLens.Index(PAPERS);
  documents = new Map(PAPERS.map(d => [d.id,d]));
  readSaved();
  $('#count').textContent = saved.size;
  $('#size').textContent = format(PAPERS.length);
  $('#searchForm').onsubmit = event => { event.preventDefault(); runSearch(); };
  $('#clear').onclick = () => { $('#query').value = ''; runSearch(); $('#query').focus(); };
  $$('.examples button').forEach(el => el.onclick = () => { $('#query').value = el.textContent; runSearch(); });
  $$('aside input').forEach(el => el.onchange = runSearch);
  $('#export').onclick = exportCSV;
  $('#run').onclick = benchmark;
  $('#filter').onchange = () => { testPage=1; renderTests(); };
  $('#about').onclick = about;
  $('#dismiss').onclick = () => $('#detail').close();
  document.addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.save) toggleSave(data.save);
    if (data.open) showPaper(data.open);
    if (data.test) {
      replay = TEST_QUERIES.find(q => q.id === data.test);
      $('#query').value = replay.query;
      $('#all').checked = false;
      runSearch();
      location.hash = 'search';
    }
  });
  window.addEventListener('hashchange',navigate);
  runSearch();
  $('#loading').hidden = true;
  navigate();
}

try { start(); }
catch (error) {
  $('#loading').hidden = false;
  $('#loading').textContent = 'Could not build the search index. Extract the full project with its data folder and reopen index.html.';
  console.error(error);
}
