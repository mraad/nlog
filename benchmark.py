"""Collect raw translations. Run from the repository root, then use tools/score.mjs."""
import csv
import json
import sys
import time
from pathlib import Path

import httpx
from text_to_sql import CHAT_URL, PROMPT, chat_payload, checked_sql

PORTS = {"q25": 11440, "q4": 18104, "vllm-bf16": 18105, "llama-bf16": 18111, "llama-nvfp4": 18113}
FORMATS = {"llama-q8": "Q8_0", "llama-bf16": "BF16", "llama-nvfp4": "NVFP4"}


def model_info(client, model):
    if model in FORMATS:
        props = client.get("/props").raise_for_status().json()
        if Path(props["model_path"]).name != f"Qwen3.8-27B-{FORMATS[model]}.gguf":
            raise SystemExit(f"Unexpected model: {props['model_path']}")
        return {"runtime": "llama.cpp", **{k: props[k] for k in ("build_info", "model_path", "model_ftype")}}
    if model == "q25":
        return {"runtime": "Ollama", **client.get("/api/ps").raise_for_status().json()}
    return {"runtime": "vLLM", **client.get("/version").raise_for_status().json(),
            "models": client.get("/v1/models").raise_for_status().json()["data"]}


def generate(client, model, question):
    payload = chat_payload(question)
    if model == "q25":
        response = client.post("/api/chat", json={
            "model": "qwen2.5-coder:32b", "stream": False, "messages": payload["messages"],
            "options": {"temperature": payload["temperature"], "num_predict": payload["max_tokens"]},
        })
        data = response.raise_for_status().json()
        return data["message"]["content"], data["done_reason"]
    if model == "q4":
        # Qwen4's tokenizer-compat/chat_template.jinja for text-only, thinking off.
        prompt = ("<|im_start|>system\nReasoning effort is set to off.<|im_end|>\n"
                  f"<|im_start|>system\n{PROMPT}<|im_end|>\n"
                  f"<|im_start|>user\n{question}<|im_end|>\n"
                  "<|im_start|>assistant\n<think></think>")
        response = client.post("/v1/completions", json={
            "model": model, "prompt": prompt, "temperature": payload["temperature"], "max_tokens": payload["max_tokens"],
        })
        data = response.raise_for_status().json()["choices"][0]
        return data["text"], data["finish_reason"]
    response = client.post("/v1/chat/completions", json=payload)
    data = response.raise_for_status().json()["choices"][0]
    return data["message"]["content"], data["finish_reason"]


if __name__ == "__main__":
    model = sys.argv[1] if len(sys.argv) > 1 else "llama-q8"
    target = "vllm-bf16" if model == "q3" else model
    if target not in ("llama-q8", *PORTS):
        raise SystemExit(f"Unknown benchmark model: {model}")
    cases = list(csv.DictReader(Path("tools/nlog_cases.tsv").read_text().splitlines(), delimiter="\t"))
    assert len({c["question"] for c in cases}) == len(cases) == 50
    base = CHAT_URL.split("/v1/")[0] if target == "llama-q8" else f"http://127.0.0.1:{PORTS[target]}"
    with httpx.Client(base_url=base, timeout=120, trust_env=False) as client:
        print("Warm-up", checked_sql(*generate(client, target, "How many wellbores are there?")))
        identity = model_info(client, target)
        Path("tools/out").mkdir(exist_ok=True)
        Path(f"tools/out/{model}.meta.json").write_text(json.dumps(identity, indent=2) + "\n")
        with Path(f"tools/out/{model}.jsonl").open("w") as out:
            for i, case in enumerate(cases, 1):
                start = time.perf_counter()
                answer, reason = generate(client, target, case["question"])
                row = dict(id=i, question=case["question"], ms=round((time.perf_counter()-start)*1000), answer=answer)
                try:
                    row["sql"] = checked_sql(answer, reason)
                except Exception as error:
                    row["error"] = str(error)
                print(json.dumps(row), file=out, flush=True)
