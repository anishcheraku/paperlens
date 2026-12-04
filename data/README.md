# SciFact data

PaperLens includes a reformatted copy of the SciFact retrieval corpus and the test portion of its BEIR relevance judgments. The files ship with the project so a browser can run the same search and evaluation offline.

## Credits and licensing

- David Wadden et al. (2020), [Fact or Fiction: Verifying Scientific Claims](https://aclanthology.org/2020.emnlp-main.609/). We use SciFact queries and relevance annotations under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [the authors’ license notice](https://github.com/allenai/scifact/blob/master/LICENSE.md).
- Kyle Lo et al. (2020), [S2ORC: The Semantic Scholar Open Research Corpus](https://aclanthology.org/2020.acl-main.447/). The abstracts are part of S2ORC and are distributed with SciFact under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Individual works retain their original authorship.
- Nandan Thakur et al. (2021), [BEIR](https://arxiv.org/abs/2104.08663). The input is the [SciFact ZIP](https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip) from the [BEIR dataset list](https://github.com/beir-cellar/beir#beir-available-datasets).

## Rebuild the files

Python 3.9 or newer is sufficient. From the project root, run `python3 tools/prepare.py` to download and check the archive, then regenerate both scripts. To use a previously downloaded file, run `python3 tools/prepare.py /path/to/scifact.zip` instead. This step is optional.

The expected SHA-256 is `536e14446a0ba56ed1398ab1055f39fe852686ecad24a6306c80c490fa8e0165`. The published BEIR MD5 is `5f7d1de60b170fc8027bb7898e2efca1`.

| Output | Input and transformation |
| --- | --- |
| `papers.js` | Keep the title, text and ID of all 5,183 rows in `corpus.jsonl`. Rename `_id` to `id`, omit metadata and preserve the original order. |
| `queries.js` | Join `queries.jsonl` with `qrels/test.tsv` by query ID. Retain the text of 300 test queries and group 339 positive paper IDs by query. Omit the training split and sentence annotations. |

The scripts store arrays as `globalThis.PAPERS` and `globalThis.TEST_QUERIES`. Reformatting retains the input titles and texts. Search lowercases and tokenizes copies in memory. Preserve these credits with the data.
