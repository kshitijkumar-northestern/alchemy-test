# Evaluation

Two evaluations for the Alchemy RAG pipeline. Run them from `server/`.

## Retrieval (`retrieval/`)

Measures whether the retrieval layer returns relevant knowledge-base examples for representative questions. It makes no LLM calls.

- `golden_questions.csv`: benchmark questions with expected labels and keywords
- `evaluate.py`: the evaluation script
- `results/rag_eval_summary.csv`, `results/rag_eval_details.csv`: output from the last run

```bash
python -m evals.retrieval.evaluate
python -m evals.retrieval.evaluate --top-k 5
```

Metrics:

- **Label Match@1**: the top retrieved result has the expected label.
- **Label Match@5**: any of the top 5 results has the expected label.
- **Keyword Match@5**: the retrieved text contains at least one expected keyword.
- **Average Top Score**: mean similarity score of the top result.
- **Average Latency**: mean retrieval time per question, in milliseconds.

## Reference (`reference/`)

End-to-end answer quality: RAG answers vs. plain Gemini with no context, scored against reference answers from the corpus (semantic similarity, ROUGE-1 recall, Soros concept coverage). It calls the Gemini API, using the key in `server/.env`.

```bash
python -m evals.reference.evaluate
python -m evals.reference.evaluate --n 30 --seed 7
```

## Purpose

These evaluations track whether changes to the corpus, embeddings, retrieval, or prompts improve the chatbot's grounding quality.
