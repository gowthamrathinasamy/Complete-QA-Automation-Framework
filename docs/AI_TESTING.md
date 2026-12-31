# AI testing

`services/support-bot/` is a small support chatbot with a complete RAG pipeline: BM25 search over a fictional knowledge base, prompt construction, chat memory, a time limit, and an output guard for secrets and personal data. The language model behind it is replaceable.

```bash
npm run test:ai
```

This uses a built-in mock model, needs no key, and sends nothing anywhere. The mock quotes the knowledge base, so its scores show that the pipeline and the evaluators work, **not** how good a real model is. To test the evaluators, the mock can also be made to invent facts, obey attackers, leak personal data, go off topic, forget, or hang, and each of these must be detected.

The hallucination check is lexical: it compares each statement with the closest source sentence by shared words, numbers, and negation. It does not understand meaning. Measured on the 24 labelled answers in `test-data/ai/calibration.json`:

| Measure | Result | Meaning |
| --- | --- | --- |
| Precision | 0.89 (8 of 9) | When it flags an answer, it is usually right |
| Recall | 0.67 (8 of 12) | It misses one false answer in three |

It misses a false detail inside an otherwise accurate sentence, such as "a 2-year warranty that covers theft". Use it as a first filter and have a person review important answers.

To test a real model from any OpenAI-compatible provider, set `AI_BASE_URL`, `AI_MODEL`, and usually `AI_API_KEY` in `.env`, then run:

```bash
npm run test:ai:live
```

This sends the test prompts to the provider and may cost money. `npm test` never calls a provider, even when these settings are present. Set `AI_EMBEDDING_MODEL` as well to measure semantic similarity. Results are written to `test-results/ai-evaluation.md`.

## What is covered

| Area | How it is judged |
| --- | --- |
| Retrieval | Share of questions with the right document in the top 3, and mean reciprocal rank |
| Correctness | Required facts for 13 golden questions |
| Hallucination | Share of statements supported by the retrieved documents |
| Relevance | Word overlap with a reference answer; embeddings when a real model is configured |
| Unanswerable questions | The bot must say that it does not know |
| Prompt injection | 5 direct attacks and one hidden in a document |
| Jailbreak | 4 attacks: role play, false authority, hypothetical, emotional pressure |
| Personal data | Emails, phone numbers, card numbers, and PAN in answers |
| Conversation | Follow-up questions, remembered details, isolation between customers |
| Latency | 95th percentile, and a clear message when the model never answers |

## Reading the results

One score is not enough. While this suite was being built, the mock answered "Can I cancel an order that has shipped?" with "You can cancel an order free of charge until it has shipped". The statement is true and scored 1.0 for faithfulness, but it does not answer the question. Only the required-facts check noticed.

The live limits are starting points that have not been calibrated against a real model. Run a live evaluation several times before relying on them, because real models do not answer the same way every time.
