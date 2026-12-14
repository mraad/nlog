# NLOG text-to-SQL benchmark

14 December 2026 · Source: NLOG.NL (TNO – Geological Survey of the Netherlands), release 2026-09-23.

## Earlier vLLM follow-up

See the [four-GPU runtime comparison](LLAMA_CPP.md) for a fresh vLLM baseline and three llama.cpp runs with Qwen3.8-27B.

[Qwen3.8-27B with the revised prompt](q3-production.json) executed all 50 questions and matched **49/50**. The median was 1.67 s and p95 was 4.32 s. Browser tests shared this endpoint during the follow-up. The prompt was tuned on these questions, so this is regression coverage rather than an independent accuracy estimate.

Replaying all 150 saved answers through the updated scorer preserved the results below. Adding depth conventions alone raised Qwen2.5 from 43 to 46 matches and Qwen3.8 from 46 to 48. The production prompt also describes interval counts, well intersections, distances between named wells and the measurement labels from the [PDF review](DATA_NOTES.md). It matched cases 5 and 49.

Case 8 regressed. The model intersected two sets of wells, allowing different stations to meet each condition (1,015 wells). Both limits must apply at the same station (736 wells).

```sql
SELECT count(DISTINCT nitg_nr) FROM station
WHERE z < -3500 AND ah < 4000;
```

## Original comparison

**Qwen3.8-27B gave the most correct answers.** It solved five cases missed by Qwen2.5 and missed two the baseline got right. The improvement was concentrated in depth filters. Qwen4 was fastest but five answers failed the production output checks and two more referenced a nonexistent table. The viewer now uses Qwen3.8. These historical scores use the original prompt.

| Deployment and raw results | Correct | Executable | Executed but wrong | Median | p95 | GPU allocation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Qwen2.5-Coder 32B Q4_K_M](q25.json) | 43/50 | 49/50 | 6 | 896 ms | 1,850 ms | 27.4 GiB |
| [Qwen3.8-27B BF16](q3.json) | 46/50 | 50/50 | 4 | 1,512 ms | 3,570 ms | 80.5 GiB |
| [Qwen4-35B-A3B FP8](q4.json) | 42/50 | 43/50 | 1 | 403 ms | 753 ms | 81.7 GiB |

| Correct out of ten | Depth | Spatial | Dates | Samples | Joins |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5 | 5 | 10 | 9 | 10 | 9 |
| Qwen3.8 | 9 | 9 | 9 | 10 | 9 |
| Qwen4 | 7 | 10 | 9 | 7 | 9 |

All three matched all five map results. All missed cases 5 and 49. The first asks for vertical thickness of Chalk intervals. There are 2,608 over 300 metres, calculated as `tv_bottom + z` because the bottom depth is positive down and the top elevation is positive up. The second asks for gas deeper than the shallowest Chalk top in a well. Compare `min(gas.z)` with `max(stratigraphy.z)` for Chalk, giving 312 wells. Along-hole distance is unsuitable for this comparison. Explicit guidance about these columns is worth testing separately.

GPU figures are observed board memory from nvidia-smi on separate GPUs, including cache reservations. The Ollama baseline used a 32K context. vLLM reserved 85% of each card for the candidates, with 4K context per request. It reported 50.13 GiB for Qwen3.8 model loading and 35.66 GiB for Qwen4 with n-gram embeddings offloaded to host RAM. The allocations are not minimum hardware requirements.

The installed vLLM build rejected Qwen4 native chat encoding at warm-up. For the entire Qwen4 run, the driver formatted the fixed messages using the text-only, thinking-off format from the cached tokenizer-compat template and sent them to the completions endpoint. This can tokenize differently from native chat. Recheck Qwen4 with native encoding before drawing conclusions about the model in other deployments.

## Protocol

The [50 English questions and reference queries](../tools/nlog_cases.tsv) were fixed before generation. Each category has ten questions. Five questions request maps. The rest ask for counts, other aggregates or grouped summaries. None of the seven earlier comparison questions was reused verbatim. Some questions resemble the examples in the production prompt. This is a single-dataset regression test.

- Each endpoint received the same [system prompt and Parquet schema](../text_to_sql.py) at the time of comparison, one user question at a time, in file order. Temperature 0, 512 output tokens, no retries or SQL repair. Thinking disabled on the newer models.
- [Generation](../benchmark.py) uses a persistent client over SSH loopback. Times are wall-clock milliseconds from sending the request through receipt of the full response. They exclude one separate warm-up, startup, SQL execution and drawing. Median averages the central pair. p95 is the 48th fastest of 50. Different serving engines, quantizations and model templates make this a comparison of deployments.
- [Scoring](../tools/score.mjs) applies the production SQL checks during collection and executes the wrapped queries on the locked viewer connection in Chrome. Reference SQL also ran in the native DuckDB CLI. Executable means the answer passed the parser and ran in WASM. An execution error is a miss.
- Compare unordered rows including multiplicity, preserving column order for summaries and ignoring summary aliases. Round numbers to nine significant digits. For maps compare lon, lat, z and requested value by column name, ignoring extra fields. The JSON reports row counts for maps but the check compares every projected row. A match on one dataset cannot prove semantic equivalence.

## Reproduction

Use the [viewer setup](OPERATIONS.md). The benchmark target `q3` is a compatibility alias for `vllm-bf16`. Use port 18105 for the historical q3 BF16 service. The two temporary vLLM servers used separate RTX PRO 6000 Blackwell GPUs on GC1, vLLM 0.35.0rc1.dev570+g3a1f13268, CUDA 13.2 PyTorch build. Use the installed vLLM environment on GC1. Use the following function to run each server in a separate shell and forward ports 18105 and 18104 to the same localhost ports over SSH.

```sh
export PATH="${VLLM_ENV:?Set VLLM_ENV to your vLLM environment}/bin:$PATH"
export CUDA_HOME=/usr/local/cuda
serve_candidate() {
  CUDA_VISIBLE_DEVICES="$1" HF_HUB_OFFLINE=1 vllm serve "$HOME/.cache/huggingface/hub/models--Qwen--$2/snapshots/$3" \
    --host 127.0.0.1 --port "$4" --served-model-name "$5" --max-model-len 4096 \
    --max-num-seqs 1 --language-model-only --gpu-memory-utilization 0.85
}
serve_candidate 0 Qwen3.8-27B 8c0b3d30f3ae96f5c7f774de704bf0ada83e422a 18105 q3
serve_candidate 1 Qwen4-35B-A3B-FP8 96ea0a8503cae69ab63ba4710bce595e50d2998e 18104 q4
```

Run locally from the repository root with the viewer on port 8765 and Chrome and tools dependencies installed. The scorer writes to tools/out to preserve the published results. For production alone run the commands with llama-q8 only. The old q25 baseline additionally needs this loopback Ollama instance if absent, on a separate free GPU.

```sh
ssh -f -o ExitOnForwardFailure=yes -L 127.0.0.1:11440:127.0.0.1:11440 gc1 'set -e; umask 077; mountpoint -q /opt/dlami/nvme; export OLLAMA_MODELS=/opt/dlami/nvme/nlog-ollama; mkdir -p "$OLLAMA_MODELS"; test -O "$OLLAMA_MODELS"; CUDA_VISIBLE_DEVICES=3 OLLAMA_HOST=127.0.0.1:11440 exec ollama serve > ~/nlog-ollama-nvme.log 2>&1'
curl -fsS http://127.0.0.1:11440/api/pull -d '{"model":"qwen2.5-coder:32b","stream":false}'
```

```sh
mkdir -p tools/out
for model in q25 vllm-bf16 q4; do
  uv run --with httpx --with 'duckdb>=1.4,<2' python -B benchmark.py "$model" || exit 1
done
node tools/score.mjs q25 vllm-bf16 q4
```

## Earlier Qwen2.5-Coder comparison

Seven count questions covered sampling since 2000 (7), both Chalk and Rotliegend (1,679 wells), other wells within 50 km of L10-07 (784), at least ten porosity measurements north of 53° (688 wells), gas without Rock-Eval (510 wells), analysis lag over 30 days (96 samples), and along-hole depth exceeding vertical depth by at least 1 km (422 wells).

Using the original prompt, 7B matched four reference results and 32B matched five. After adding guidance on date subtraction and counting groups, 7B matched four and 32B matched seven. This checks results on this release, with prompt tuning on the same questions. It does not establish general accuracy. Warm 32B Ollama requests took 0.5–1.83 seconds in the second run. The initial cold request took 26 seconds.
