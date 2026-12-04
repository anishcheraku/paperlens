// Shared by the offline browser app and the Node test and evaluation tools.
(function () {
  'use strict';

  const STOP = new Set(('a an and are as at be been being but by do does for from had has have how ' +
    'in into is it its of on or that the their these this those to was were what when where ' +
    'which who why with').split(' '));
  const WORD = /[\p{L}\p{N}]+/gu;
  const K1 = 1.2;
  const B = 0.75;
  const unique = array => Array.from(new Set(array));
  const tokens = text => (text.toLowerCase().match(WORD) || []).filter(word => !STOP.has(word));

  class Index {
    constructor(documents) {
      this.docs = documents;
      this.postings = new Map();
      this.lengths = new Uint32Array(documents.length);
      this.norms = new Float64Array(documents.length);
      let total = 0;
      documents.forEach((doc, i) => {
        const counts = new Map();
        for (const term of tokens(doc.title + ' ' + doc.text)) {
          counts.set(term, (counts.get(term) || 0) + 1);
          this.lengths[i]++;
        }
        total += this.lengths[i];
        for (const [term, count] of counts) {
          if (!this.postings.has(term)) this.postings.set(term, { hits: [] });
          this.postings.get(term).hits.push({ i, count });
        }
      });

      const n = documents.length;
      this.avgLength = total / n || 1;
      // The collection is fixed. Cache document-side weights for both rankers.
      for (const entry of this.postings.values()) {
        const df = entry.hits.length;
        entry.idf = Math.log((1 + n) / (1 + df)) + 1;
        entry.bmIdf = Math.log1p((n - df + 0.5) / (df + 0.5));
        for (const hit of entry.hits) {
          const { i, count } = hit;
          const penalty = K1 * (1 - B + B * this.lengths[i] / this.avgLength);
          hit.bm25 = entry.bmIdf * count * (K1 + 1) / (count + penalty);
          hit.weight = (1 + Math.log(count)) * entry.idf;
          this.norms[i] += hit.weight ** 2;
        }
      }
      for (let i = 0; i < n; i++) this.norms[i] = Math.sqrt(this.norms[i]);
    }

    query(text) {
      const terms = unique(tokens(text));
      const known = terms.filter(term => this.postings.has(term));
      const norm = Math.sqrt(known.reduce((sum, t) => sum + this.postings.get(t).idf ** 2, 0));
      return { terms, known, norm };
    }

    contribution(entry, hit, model, norm) {
      if (model === 'bm25') return hit.bm25;
      if (model === 'tfidf') return (hit.weight * entry.idf) / (this.norms[hit.i] * norm);
      throw new Error('Unknown ranking model');
    }

    search(text, model = 'bm25', allTerms = false) {
      const { terms, known, norm } = this.query(text);
      const scores = new Map();
      if (allTerms && terms.length !== known.length) return [];
      for (const term of known) {
        const entry = this.postings.get(term);
        for (const hit of entry.hits) {
          const i = hit.i;
          let result = scores.get(i);
          if (!result) {
            result = { i, doc: this.docs[i], score: 0, matches: 0 };
            scores.set(i, result);
          }
          result.score += this.contribution(entry, hit, model, norm);
          result.matches++;
        }
      }
      return Array.from(scores.values())
        .filter(r => !allTerms || r.matches === terms.length)
        .sort((a, b) => b.score - a.score || a.i - b.i);
    }

    explain(text, model, i) {
      const { known, norm } = this.query(text);
      return known.flatMap(term => {
        const entry = this.postings.get(term);
        const hit = entry.hits.find(h => h.i === i);
        if (!hit) return [];
        const contribution = this.contribution(entry, hit, model, norm);
        return [{ term, count: hit.count, df: entry.hits.length, contribution }];
      }).sort((a, b) => b.contribution - a.contribution);
    }
  }

  // Binary relevance. Documents outside the supplied judgments earn zero gain.
  function metrics(results, relevant, k = 10) {
    const truth = new Set(relevant);
    let hits = 0, rr = 0, dcg = 0, ideal = 0;
    for (let i = 0; i < k; i++) {
      const gain = 1 / Math.log2(i + 2);
      if (i < truth.size) ideal += gain;
      if (!results[i] || !truth.has(results[i].doc.id)) continue;
      hits++;
      if (!rr) rr = 1 / (i + 1);
      dcg += gain;
    }
    return { recall: hits / truth.size || 0, rr, ndcg: dcg / ideal || 0 };
  }

  function evaluate(index, queries, model) {
    const rows = queries.map(q => {
      const matches = index.search(q.query, model);
      const first = matches.findIndex(r => q.relevant.includes(r.doc.id));
      return { id: q.id, ...metrics(matches, q.relevant), rank: first < 0 ? null : first + 1 };
    });
    const averages = {};
    for (const metric of ['recall', 'rr', 'ndcg']) {
      averages[metric] = rows.reduce((sum, r) => sum + r[metric], 0) / rows.length || 0;
    }
    return { model, averages, rows };
  }

  const api = { Index, tokens, metrics, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.PaperLens = api;
})();
