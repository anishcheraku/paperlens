# PaperLens implementation

## Architecture

PaperLens is a static application. All files needed at runtime live in the repository. Classic scripts avoid a server-side database, module loader or client-side fetch from a local file URL.

| File | Responsibility |
| --- | --- |
| [index.html](../index.html) and [style.css](../style.css) | Accessible controls, result list, native details dialog, saved list and benchmark table |
| [app.js](../app.js) | Attach event handlers, render safe snippets, paginate, save IDs, export CSV and navigate via URL fragments |
| [search.js](../search.js) | Shared tokenization, indexing, ranking, explanations and metrics |
| [tools/prepare.py](../tools/prepare.py) | Check the source archive and prepare the [two data files](../data/README.md) |
| [tools/evaluate.js](../tools/evaluate.js) | Run the same benchmark from Node and optionally serialize rows as JSON |
| [tests/search.test.js](../tests/search.test.js) | Small hand-calculated examples and regression checks on the full dataset |

## Building the index

`Index` concatenates each title and abstract once, with equal weight. The tokenizer lowercases the string and extracts contiguous runs of Unicode letters or numbers. Hyphens, punctuation and whitespace separate tokens. For example, `IL-6` becomes `il` and `6`. A short, fixed English stop list removes common function words. Both indexing and querying use this list. There is no stemmer.

For each document, a temporary map counts occurrences of each term. Each unique term adds one posting containing the document’s array position and count. The final index has 35,905 distinct terms. A posting list's length is the document frequency. Typed arrays hold document lengths and vector norms.

The index has no access to relevance labels. After building postings, the index precomputes BM25 contributions, TF-IDF weights and document norms. A page reload rebuilds the index. The saved list stores only paper IDs in local storage under `paperlens.saved.v1`. Saving falls back to memory if storage fails.

## Query processing

`Index.query` removes duplicate query tokens. The default search accumulates scores for documents matching at least one indexed token. Unknown words contribute no score. In all-terms mode a single unknown word prevents a match. The engine then checks that the number of matched terms equals the number of distinct query tokens. Results sort by descending score, then original corpus order.

The interface displays ten papers per page. It shows a short excerpt near the first matching word, escapes text as HTML and highlights matching tokens. Opening a paper calls `Index.explain` for that document. It uses the ranking calculation to populate the table of terms, occurrence counts and contributions. The unrounded contributions sum to the full score. Bar widths show each contribution divided by the total score. Frequency bars in the sidebar scale to the most common query term.

### BM25

Let `N` be the number of documents, `df` the number containing term `t`, `f` its count in a document, `L` that document's token count and `avgL` the mean document length. Lengths exclude stop words. We use `k1 = 1.2` and `b = 0.75`.

```text
idf(t) = ln(1 + (N - df + 0.5) / (df + 0.5))
K(d)   = k1 × (1 - b + b × L / avgL)
part   = idf(t) × f × (k1 + 1) / (f + K(d))
```

Sum the parts over distinct matching terms. The positive IDF variant keeps frequent words from contributing negative scores. Repeating a word has diminishing returns. A larger document length increases the denominator. In a four-document example with `df = 2`, `f = 2`, `L = 3` and `avgL = 2`, the contribution is `ln(2) × 4.4 / 3.65`.

### TF-IDF cosine

```text
idf(t) = ln((N + 1) / (df + 1)) + 1
w(d,t) = (1 + ln(f)) × idf(t) for f > 0, otherwise 0
w(q,t) = idf(t) for each distinct indexed query term
part   = w(d,t) × w(q,t) / (norm(d) × norm(q))
```

Each norm is the square root of the sum of squared weights in its entire vector. The score is the sum of parts. The document norm includes non-query words. The engine never divides by an empty document’s norm because such a document has no postings.

The example `sleep circadian rhythm` illustrates the difference between frequency and weight. In paper 31554917, “rhythm” occurs six times and “sleep” twelve times. Their respective document frequencies are 14 and 31. Under TF-IDF, the smaller document frequency gives “rhythm” enough extra weight to contribute slightly more.

## Evaluation

`evaluate` searches every held-out query with all-terms mode off. It uses the official positive paper IDs as binary judgments and assigns zero gain to every unlisted document. The test set includes 300 queries with 339 positive pairs. No query is skipped.

For a query with `R` labeled papers, each metric looks at positions 1 through 10.

- **Recall@10** divides the number of retrieved labeled papers by `R`.
- **Reciprocal rank@10** gives `1 / rank` for the first labeled result and zero for a miss. MRR is the mean of these values.
- **nDCG@10** adds `1 / log2(rank + 1)` at each labeled position and divides by the ideal sum for ranks 1 through `min(R,10)`.

Every reported metric is the arithmetic mean over queries. For example, if two documents are relevant and only one appears at rank 2 within the top ten, recall and reciprocal rank are each 0.5. The normalized discounted gain is about 0.387.

The benchmark table separately displays the first relevant position over the full ranked list. A dash represents no labeled match at any rank. A rank greater than ten still counts as a miss for reciprocal rank. Filtering the table changes which cases are shown, leaving the dataset averages intact. Selecting a case reruns it in Search and labels judged papers after ranking.

### Cases to inspect

| Test ID | First BM25 rank | First TF-IDF rank | Interpretation |
| --- | ---: | ---: | --- |
| 3 | 2 | 3 | BM25 places paper 14717500 one position earlier. |
| 36 | 8 | 5 | TF-IDF produces the earlier first hit. Two papers are labeled relevant. |
| 1 | — | — | Paper 31715818 shares no indexed query term. Changing weights cannot recover it. |

## Runtime and limitations

For `T` tokens and `P` distinct term–document pairs, construction takes expected `O(T + P)` time. Storage scales with the original texts, vocabulary, document count and `P`. Searching visits the postings of the query terms, then sorts `M` candidate documents in `O(M log M)` time. The browser runs evaluation on its main thread and may pause briefly. For a larger collection, a worker and a bounded top-k heap would reduce blocking.

Vocabulary mismatch, inflection and negation limit exact-word matching. The labels are incomplete judgments on retrieval, so an unlabeled match can still be useful. Scores quantify textual relevance to a query. A claim and a paper contradicting it can share many terms.

## Verification

Run `node --test tests/search.test.js` from the project root. The tests cover hand-computed scores, Unicode tokenization, query repetition, unknown words, tie-breaking, score reconstruction, cutoff metrics, individual misses, label integrity and full benchmark reproduction. Run `node tools/evaluate.js --json` to inspect each query separately.

For background, see the Stanford information retrieval text on [document scoring](https://nlp.stanford.edu/IR-book/html/htmledition/scoring-term-weighting-and-the-vector-space-model-1.html) and [BM25](https://nlp.stanford.edu/IR-book/html/htmledition/okapi-bm25-a-non-binary-model-1.html). The formulas above specify the exact smoothing and weighting choices in this implementation.
