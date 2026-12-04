'use strict';
const { Index, evaluate } = require('../search.js');
require('../data/papers.js');
require('../data/queries.js');

const index = new Index(PAPERS);
const results = ['bm25', 'tfidf'].map(model => evaluate(index, TEST_QUERIES, model));
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log(PAPERS.length, 'papers /', TEST_QUERIES.length, 'test queries');
  console.table(results.map(({model, averages}) => ({
    model, 'nDCG@10': averages.ndcg.toFixed(4),
    'Recall@10': averages.recall.toFixed(4), 'MRR@10': averages.rr.toFixed(4)
  })));
}
