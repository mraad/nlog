# Qwen3.8-27B on GC1

14 December 2026 · Source: NLOG.NL (TNO – Geological Survey of the Netherlands).

## Current regression results

Both runs used the [revised instructions](../text_to_sql.py) and the same 50 questions. The instructions distinguish a condition on one station from conditions on separate rows. They show how to count child records for each well, including wells with zero matches.

| Run | Matched | Executed | Median | p95 |
| --- | ---: | ---: | ---: | ---: |
| 1 | 50/50 | 50/50 | 994.5 ms | 1,951 ms |
| 2 | 50/50 | 50/50 | 991 ms | 1,943 ms |

The [saved results](q8-verified.json) contain the model identity and each query once. The SQL and result values matched across both runs. Each `ms` pair gives the first and second times in order. Case 8 returned 736 wells. Case 48 returned one row with the value 1,817. These questions guided the prompt changes. The scores measure regression coverage on the current export. They do not predict accuracy on new questions.

## Earlier checks after the switch

The viewer now uses llama.cpp Q8_0 on GC1 GPU 2. The full Chrome test passed. All seven English questions returned the expected results. Both 50-question runs below used the production tunnel on port 18103. All 100 queries executed.

| Production run | Correct results | Median | p95 | Missed cases |
| --- | ---: | ---: | ---: | --- |
| [Installation check](q8-install.json) | 48/50 | 1,024.5 ms | 2,074 ms | 8, 48 |
| [Repeat after the browser test](q8-repeat.json) | 48/50 | 993.5 ms | 2,068 ms | 8, 48 |

The original Q8_0 result of 49/50 did not repeat. Both production runs returned 1,015 wells for case 8. Both returned one row per well for case 48. The [viewer guide](TEXT_TO_SQL.md#review-the-sql) gives the correct SQL. The cause of the change in case 8 is unknown. Temperature zero did not ensure identical output.

### Repeat the production check

Keep the viewer and the model running. Use the repository root in a second local terminal.

1. Generate the translations with the default Q8_0 target.

   ```sh
   uv run --with httpx --with 'duckdb>=1.4,<2' python -B benchmark.py
   ```

2. Check `tools/out/llama-q8.meta.json` for the build and model file. The driver rejects an unexpected GGUF filename.

3. Score the translations in Chrome.

   ```sh
   node tools/score.mjs llama-q8
   ```

4. Inspect `tools/out/llama-q8.json` for mismatches or errors.

Save the files before another run. Subsequent runs overwrite the same output names.

## Original four-GPU comparison

In this run, llama.cpp Q8_0 matched the vLLM score with 32% lower median latency and 41% lower p95. All 200 queries executed in the viewer. All four configurations matched all ten spatial and all ten temporal results.

| Runtime and per-question results | GPU | Matched | Median | p95 | Observed GPU memory | Startup |
|---|---:|---:|---:|---:|---:|---:|
| [vLLM BF16](vllm-bf16.json) | 0 | 49/50 | 1.47 s | 3.49 s | 80.7 GiB | ~51 s |
| [llama.cpp BF16](llama-bf16.json) | 1 | 48/50 | 1.60 s | 3.53 s | 49.0 GiB | 6.36 s |
| [llama.cpp Q8_0](llama-q8.json) | 2 | 49/50 | 1.01 s | 2.08 s | 26.6 GiB | 3.91 s |
| [llama.cpp NVFP4](llama-nvfp4.json) | 3 | 48/50 | 0.80 s | 1.70 s | 17.7 GiB | 3.08 s |

Two questions accounted for every miss.

- **8, station depth.** Only Q8_0 applied both depth conditions to the same station. It returned 736 wells. The others allowed different stations to satisfy each condition and returned 1,015.
- **48, path vertices.** Only vLLM returned the single count of 1,817 wells. Each llama.cpp configuration returned 1,817 separate rows, one count per well.

The [production service](OPERATIONS.md) now runs llama.cpp Q8_0 on GPU 2. Check grouped counts and same-row conditions when you review SQL. This run did not measure concurrent users.

## Method

The baseline ran first on vLLM `0.35.0rc1.dev570+g3a1f13268` with the [BF16 snapshot](BENCHMARK.md#reproduction). The three llama.cpp servers ran concurrently on separate GPUs using build 12977 (`1579b0254`). All three GGUF files passed SHA-256 verification.

Use the same [50 cases](../tools/nlog_cases.tsv), [production prompt](../text_to_sql.py) and [scoring rules](BENCHMARK.md#protocol) on all four endpoints. The prompt was tuned on this suite. This measures regressions on one data release, not accuracy on unseen questions. Each endpoint receives a separate warm-up followed by one request at a time. The timers include the SSH round trip and generation. Database execution and rendering are excluded.

During this comparison, vLLM stayed online on GPU 0. Its startup estimate comes from process start at 10:21:50 UTC and route registration at 10:22:41 UTC during its prior launch. For each temporary llama.cpp server the timer runs from process launch to an HTTP 200 from /health, polled every 200 ms on GC1. The GGUF files had just been checksummed, so filesystem caching may help. These startup observations are not a controlled cold-start comparison.

GPU memory is observed board usage on individual RTX PRO 6000 Blackwell cards. vLLM reserves 85% of the GPU including cache. This does not measure minimum memory. All configurations use 4,096 context tokens, one slot, temperature zero, a 512-token response cap and thinking disabled. The BF16 runtimes use different model packaging and potentially different chat templates. The Q8 and NVFP4 runs change weight precision too.

## Reproduction

Use the [historical q3 command](BENCHMARK.md#reproduction) for vLLM on GPU 0 and port 18105. Keep [production Q8_0](OPERATIONS.md) on GPU 2 and port 18103. On GC1, use the [ggml-org GGUF release](https://huggingface.co/ggml-org/Qwen3.8-27B-GGUF/tree/04022f64f79dd60cc01a1916a0021683f6bf5a06) on the NVMe mount. The September build b29c606e2 failed to load the BF16 file because it expected separate SSM tensors. Extract the [llama.cpp b12977 Ubuntu CUDA 13.5 release](https://github.com/ggml-org/llama.cpp/releases/tag/b12977) into `bin12977` in the directory below.

```sh
cd /opt/dlami/nvme/nlog-gguf
hf download ggml-org/Qwen3.8-27B-GGUF Qwen3.8-27B-{BF16,Q8_0,NVFP4}.gguf \
  --revision 04022f64f79dd60cc01a1916a0021683f6bf5a06 --local-dir .
serve_gguf() {
  CUDA_VISIBLE_DEVICES="$1" ./bin12977/llama-server \
    -m "Qwen3.8-27B-$2.gguf" -ngl 99 -c 4096 -np 1 --no-webui \
    --cors-origins localhost --no-mmproj --reasoning off --alias q3 \
    --host 127.0.0.1 --port "1811$1"
}
serve_gguf 1 BF16 &
serve_gguf 3 NVFP4 &
wait
```

Forward loopback ports 18105, 18111 and 18113 to the same local ports over SSH. Run locally from the repository root with the viewer on port 8765. The driver keeps each runtime's outputs separate from the published model comparison.

```sh
mkdir -p tools/out
uv run --with httpx --with 'duckdb>=1.4,<2' python -B benchmark.py vllm-bf16
for model in llama-bf16 llama-q8 llama-nvfp4; do
  uv run --with httpx --with 'duckdb>=1.4,<2' python -B benchmark.py "$model" &
done
wait
node tools/score.mjs vllm-bf16 llama-bf16 llama-q8 llama-nvfp4
```
