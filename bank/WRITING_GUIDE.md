# Writing MHUB practice sets

Each new set is one file in `bank/sets/<section>-<short-slug>.json`. Then run `python3 bank/build_bank.py` to rebuild `questions.json`.

## Two kinds of sets
**Passage set**: a passage plus 4–7 questions about it (CARS: 5–7).
**Standalone set**: `"passage": []` and 4–6 independent questions. A question may carry its own short `"context"` (a sentence, or a small table) when it needs data.

## Shape
{"id": "<section>-<slug>", "section": "bb|cp|ps|cars", "title": "...", "topic": "<exact Kaplan chapter name, or 'CARS - Humanities' / 'CARS - Social science' / 'CARS - Natural science' / 'CARS - Philosophy / ethics'>", "minutes": <about 1.6 × number of questions, rounded>,
 "passage": ["paragraph", {"table": {"caption": "Table 1 ...", "head": ["..."], "rows": [["..."]]}}, "paragraph"],
 "questions": [{"stem": "...", "context": ["optional, standalone sets only"], "choices": ["A","B","C","D"], "answer": 0-3, "skill": "Concept application|Research design|Data interpretation|Foundations of comprehension|Reasoning within the text|Reasoning beyond the text", "why": ["why A is right/wrong", "...B", "...C", "...D"], "trap": "named trap of the most tempting wrong answer", "rule": "one-line heuristic"}]}

## Standards
- 100% original. Never copy, paraphrase, re-skin or reconstruct questions, passages, data or figures from any commercial or official prep source. Never name any outside test-prep source in a set.
- Follow the private style profile the writer is given (in the Claude project) for passage anatomy, stem phrasing, distractor design and skill mix. Never paste profile text or source text into this repo.
- Verify every fact and every calculation. If a number is computed, show it in the right answer's "why".
- Balance answer letters across a set; keep numeric choices in ascending order.
