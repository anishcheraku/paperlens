'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Index, tokens, metrics, evaluate } = require('../search.js');

const docs = [
  { id:'1', title:'Red', text:'red blue' },
  { id:'2', title:'Blue', text:'green' },
  { id:'3', title:'Red', text:'yellow green' },
  { id:'4', title:'The', text:'' }
];
const small = new Index(docs);
const ids = results => results.map(r => r.doc.id);
const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-10, `${actual} != ${expected}`);

test('tokenization handles Unicode, numbers, punctuation and stop words', () => {
  assert.deepEqual(tokens('The IL-6, β-cells in 2026.'), ['il','6','β','cells','2026']);
  assert.deepEqual(tokens('no change without sleep'), ['no','change','without','sleep']);
});

test('empty, unknown and punctuation-only queries return no documents', () => {
  for (const query of ['', '??!', 'the of an', 'phantom']) {
    assert.deepEqual(small.search(query), []);
  }
  assert.deepEqual(new Index([]).search('red'), []);
});

test('repeating a query term never multiplies its score', () => {
  for (const model of ['tfidf','bm25']) {
    assert.deepEqual(small.search('red', model), small.search('rEd red RED', model));
  }
});

test('any-term matching ignores missing words, all-term matching requires them', () => {
  assert.deepEqual(ids(small.search('red phantom')), ['1','3']);
  assert.deepEqual(small.search('red phantom','bm25',true), []);
  assert.deepEqual(ids(small.search('the red blue','tfidf',true)), ['1']);
});

test('BM25 uses title plus text frequency, saturation and length normalization', () => {
  const expected = Math.log(2) * 2 * 2.2 / (2 + 1.2 * (0.25 + 0.75*3/2));
  close(small.search('red')[0].score, expected);
  assert.equal(small.postings.get('red').hits.length, 2);
});

test('TF-IDF cosine normalizes both query and document', () => {
  const weight = 1 + Math.log(2);
  const expected = (weight+1) / (Math.sqrt(2)*Math.sqrt(weight**2+1));
  close(small.search('red blue','tfidf')[0].score, expected);
  close(small.search('green blue','tfidf')[0].score, 1);
});

test('ties follow input order for both models', () => {
  const tied = new Index([docs[2], {...docs[2], id:'0'}]);
  for (const model of ['bm25','tfidf']) assert.deepEqual(ids(tied.search('yellow',model)), ['3','0']);
});

test('per-term explanations sum to the exact score for every result', () => {
  for (const model of ['bm25','tfidf']) {
    const query = 'red blue missing green';
    for (const result of small.search(query,model)) {
      const parts = small.explain(query,model,result.i);
      assert.equal(parts.length, result.matches);
      close(parts.reduce((s,p)=>s+p.contribution,0),result.score);
    }
  }
});

test('recall, reciprocal rank, and binary nDCG use a cutoff and ideal ranking', () => {
  const ranking = docs.map(doc => ({doc}));
  const m = metrics(ranking,['2','3'],2);
  const discount = 1/Math.log2(3);
  close(m.recall,0.5);
  close(m.rr,0.5);
  close(m.ndcg,discount/(1+discount));
  assert.deepEqual(metrics(ranking,['3'],2), {recall:0,rr:0,ndcg:0});
  assert.deepEqual(metrics([],['1']), {recall:0,rr:0,ndcg:0});
});

test('evaluation includes misses in the average and records a null rank', () => {
  const report = evaluate(small,[{id:'a',query:'red',relevant:['1']},
    {id:'b',query:'absent',relevant:['1']}],'bm25');
  assert.deepEqual(report.averages, {recall:0.5,rr:0.5,ndcg:0.5});
  assert.deepEqual(report.rows.map(r=>r.rank), [1,null]);
});

require('../data/papers.js');
require('../data/queries.js');

test('test judgments refer to distinct, existing SciFact papers', () => {
  const ids = new Set(PAPERS.map(p=>p.id));
  assert.equal(PAPERS.length,5183);
  assert.equal(ids.size,PAPERS.length);
  assert.equal(new Set(TEST_QUERIES.map(q=>q.id)).size,300);
  assert.equal(TEST_QUERIES.length,300);
  assert.equal(TEST_QUERIES.flatMap(q=>q.relevant).length,339);
  for (const q of TEST_QUERIES) {
    assert.ok(q.query && q.relevant.length);
    assert.ok(q.relevant.every(id=>ids.has(id)));
    assert.equal(new Set(q.relevant).size,q.relevant.length);
  }
});

test('bundled collection reproduces the walkthrough and both benchmark rows', () => {
  const index = new Index(PAPERS);
  const terms = 'sleep circadian rhythm';
  assert.equal(index.search(terms).length,69);
  assert.equal(index.search(terms,'bm25',true).length,3);
  assert.equal(index.search(terms,'tfidf',true)[0].doc.id,'31554917');
  assert.equal(index.search('aerobic fitness memory').length,149);
  assert.deepEqual(ids(index.search('aerobic fitness memory','bm25',true)),['2424794']);
  for (const [model,expected] of [['bm25',['0.6634','0.7839','0.6321']],['tfidf',['0.6327','0.7835','0.5922']]]) {
    const { averages:a } = evaluate(index,TEST_QUERIES,model);
    assert.deepEqual([a.ndcg,a.recall,a.rr].map(v=>v.toFixed(4)),expected);
  }
});
