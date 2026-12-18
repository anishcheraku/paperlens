# PaperLens

**An explainable search engine for scientific abstracts**  
Anish Cheraku · CS 410

PaperLens searches 5,183 scientific papers in the [SciFact](https://aclanthology.org/2020.emnlp-main.609/) collection. It shows how each query term affects a paper’s score, lets you switch between BM25 and TF-IDF, and compares both rankers against 300 test queries. The application, data and evaluation code run locally.

## Run it

1. Download the repository as a ZIP and extract the entire folder, or clone it.
2. Open **[index.html](index.html)** in a modern desktop browser with JavaScript enabled. Keep the `data` directory and other files in place. The index builds when the page opens.
3. The example search should show **69 results**. Replace the keywords and press Enter to run another search.

There is no package installation, account, API key or network request required for search. If your browser blocks local scripts or you want a consistent storage origin, run the following command **inside the extracted folder** using Python 3.

```sh
python3 -m http.server 8410 --bind 127.0.0.1
```

On Windows use `py -m http.server 8410 --bind 127.0.0.1`. Visit [localhost on port 8410](http://localhost:8410/) and stop the server with Ctrl+C when finished.

![PaperLens showing the first three results for sleep circadian rhythm and the ranking controls](docs/search.jpg)

## Two-minute walkthrough

1. Search for `sleep circadian rhythm`. With **BM25** and **Match all terms** off, any one of the three terms qualifies. The first paper is *A clinical approach to circadian rhythm sleep disorders.* Matching words appear in bold in the titles and in yellow in the excerpts. The sidebar counts papers per term across the entire collection. A paper can count toward several terms.
2. Enable **Match all terms**. Three papers remain. They can use the words anywhere in their title or abstract. Quotation marks do not trigger phrase matching.
3. Select **TF-IDF**, then **View abstract** on the first result. Paper 31554917 scores 0.4834. The word “rhythm” appears six times and contributes 0.1780. “Sleep” appears twelve times and contributes 0.1758. A rarer word can contribute more despite fewer occurrences. Compare positions between rankers, since the scores use different scales.
4. Click **Save paper**, close the dialog with Escape or the close button, and open **Saved**. Select **Export CSV** to download the ID, title and full abstract of each saved paper. Select **Remove from saved** to take a paper off the list. Stored IDs are local to this browser and origin. Private browsing or file restrictions can make storage temporary.
5. Open **Benchmark**. Both methods run against the test set, with any-term matching regardless of the search settings. Expand **How are the scores calculated?** for a short explanation of each column. Choose **TF-IDF ranked higher** from the filter menu. Click the first query and find the green **Labeled relevant** text at rank 5. Switch to BM25 and look at rank 8. Click **Run again** in Benchmark to recompute the scores.
6. For a second check, search `aerobic fitness memory`. Any-term matching finds 149 papers. Requiring all three leaves just paper 2424794. With BM25, “fitness” contributes the most to its score.

![Term-level scoring for the first search result](docs/explanation.jpg)

## Results

The [BEIR release of SciFact](https://github.com/beir-cellar/beir) supplies 339 positive query–paper pairs for 300 test queries. All searches use the same index. The labels are used only to measure and display relevance.

| Ranking method | nDCG@10 | Recall@10 | MRR@10 |
| --- | ---: | ---: | ---: |
| BM25 | 0.6634 | 0.7839 | 0.6321 |
| TF-IDF cosine | 0.6327 | 0.7835 | 0.5922 |

BM25 placed the first labeled paper earlier on 79 queries. TF-IDF did so on 55, and the other 166 tied, including shared misses. Both missed the top ten on 50 queries. The two methods recovered a similar share of labeled papers, but BM25 tended to put the first relevant paper closer to the top. The results describe this collection and parameter choice.

![The three metrics computed inside the app](docs/benchmark.jpg)

## Verify from a terminal

Use Node.js 20 or newer from the project directory. These checks use built-in modules only. Node is optional for the browser application.

```sh
node --test tests/search.test.js
node tools/evaluate.js
node tools/evaluate.js --json > results.json
```

The last command writes method averages and individual test rows. Each row has the query ID, three metrics and the first labeled rank across **all** matches. A missing match has a null rank. The metrics themselves stop at rank ten. See [how the evaluation works](docs/implementation.md#evaluation).

## How it works

[search.js](search.js) tokenizes each title and abstract, builds an inverted index and caches document weights. At query time it accumulates contributions only for documents that contain a query term. [app.js](app.js) displays the ranked list and score explanations, manages saved papers and runs the benchmark. The command-line tools import the same scoring and evaluation functions.

- [Implementation, formulas, test cases and limitations](docs/implementation.md)
- [Data sources, attribution, licenses and reproducible preparation](data/README.md)
- [Automated tests](tests/search.test.js)

## Troubleshooting and limits

- **Index does not load** — Extract the ZIP first. Check that `data/papers.js` and `data/queries.js` are present. Try the local server above.
- **No matches** — Check spelling, turn off Match all terms or remove narrow terms. The index uses exact tokens without stemming or synonym expansion. Empty searches and stop words alone produce no results.
- **Different result count** — Check whether **Match all terms** is selected. Rerunning a query from Benchmark resets it to any-term matching. A narrow phone screen hides the term-frequency chart.
- **Missing saved papers** — File URLs and localhost use different storage. Reopen the same location in the same browser profile. Export CSV before clearing browser data.

The collection consists mostly of biomedical literature. Search retrieves potentially relevant papers. A match does not establish that a claim is correct. Some benchmark queries are deliberately contradicted by the evidence.

## AI disclosure

OpenAI Codex helped with iterating on the implementation and writing portions of the code. The ranking engine uses local lexical retrieval. No language model processes user queries at runtime.
