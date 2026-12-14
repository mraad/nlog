# Operate the NLOG translation service

14 December 2026 · [Viewer guide](TEXT_TO_SQL.md) · [Benchmark](LLAMA_CPP.md)

Source: NLOG.NL (TNO – Geological Survey of the Netherlands).

## Deployment scope

This is a loopback development setup. For saved questions or manual SQL, use the [static viewer instructions](../README.md#rebuild-the-viewer). Translation is optional. The example SSH alias `gc1`, GPU index and NVMe path describe the benchmark machine. No server access comes with this project. Use your own authorized host and settings. Review the [data notice](../DATA_LICENSE.md) and [service terms](../THIRD_PARTY.md) before deployment.

## Translation control

[GitHub Pages](https://mraad.github.io/nlog/) serves [app/config.js](../app/config.js) with `translationEndpoint = null`. The English input stays hidden. Saved questions and SQL run in DuckDB-WASM.

For local translation, start the services below. The Python server supplies `/mcp` in place of the static configuration. Open **Enable English translation** in the viewer. Check the destination before you select **Translate and run**. The local service forwards the question to the model through the tunnel. Close the control to disable new requests. Reloading the page also closes it.

For a separate private static deployment, set `export const translationEndpoint = "/mcp";` in its copy of `app/config.js`. Route that path to a protected translation service on the same origin. Use HTTPS outside loopback. Keep credentials out of browser files. Leave the public configuration unchanged.

## Service locations

| Component | Location | Function |
| --- | --- | --- |
| Viewer | http://127.0.0.1:8765/ | Display the map and the SQL editor. |
| Model Context Protocol (MCP) | http://127.0.0.1:8765/mcp | Translate a question with the `text_to_sql` tool. |
| SSH tunnel | Local port 18103 to GC1 port 18103 | Carry requests and responses over SSH. |
| llama.cpp | GC1, GPU 2, RTX PRO 6000 Blackwell | Run Qwen3.8-27B Q8_0 with the alias `q3`. |
| DuckDB-WASM | Browser worker | Run SQL against eight local tables. |

Keep both ends of the tunnel on 127.0.0.1. The services have no user authentication. Do not expose either port to a network. The model receives the question, the schema, the instructions and the examples. The browser keeps the query results. The viewer also uses external map services and JavaScript libraries.

## Start the model

Run local commands from the repository root. Use the SSH host alias `gc1`. The model files must exist on the NVMe volume. See [Restore the files](#restore-the-files) if the volume is empty.

1. Check the local endpoint.

   ```sh
   curl -fsS http://127.0.0.1:18103/health
   ```

   If the response contains `"status":"ok"`, go to [Verify the model](#verify-the-model).

2. Check the remote listener.

   ```sh
   ssh gc1 'ss -ltnp | grep :18103'
   ```

   If the port has a listener, identify the process before you continue. For an active Q8_0 service, use [Reconnect the tunnel](#reconnect-the-tunnel).

3. Check GPU 2.

   ```sh
   ssh gc1 'nvidia-smi -i 2'
   ```

   The test used approximately 26.6 GiB of GPU memory. Do not stop another workload to free memory.

4. Start the [model launcher](../start_model.sh).

   ```sh
   ./start_model.sh
   ```

   SSH starts in the background. A successful SSH connection does not indicate model readiness.

5. Check readiness after the model loads.

   ```sh
   curl -fsS http://127.0.0.1:18103/health
   ```

   The benchmark took 3.91 seconds with cached files. A cold start can take longer.

## Verify the model

1. Check the server log.

   ```sh
   ssh gc1 'head -n 12 ~/nlog-qwen38-q8.log'
   ```

   Look for `Qwen3.8-27B-Q8_0.gguf`, `model loaded` and `127.0.0.1:18103`. The old BF16 service used the same alias. The alias alone cannot identify the model file.

2. Check the GPU allocation.

   ```sh
   ssh gc1 'nvidia-smi --query-gpu=index,name,memory.used --format=csv'
   ```

3. Check the model alias.

   ```sh
   curl -fsS http://127.0.0.1:18103/v1/models
   ```

   The response must include `q3`.

## Start the viewer

Use one server on port 8765. A static server supports saved questions and manual SQL. The translation service requires Python 3.11 or later and `uv`. The data export requires the native DuckDB CLI with the spatial extension. See [database setup](../CLAUDE.md#commands) for the source files and build procedure.

1. Create the data directory if necessary.

   ```sh
   mkdir -p app/data
   ```

2. Export the data if the files are missing or out of date.

   ```sh
   duckdb -no-agent -readonly nlog_boreholes.duckdb < export_app_data.sql
   ```

3. Start the local server if it is absent.

   ```sh
   uv run serve.py
   ```

4. Open [the viewer](http://127.0.0.1:8765/).

5. Run the [map example](TEXT_TO_SQL.md#map-deep-wells).

After a schema change, restart the local server. Reload the browser page. This gives both processes the same table definitions.

## Configuration

| Setting | Value | Purpose |
| --- | --- | --- |
| Server | llama.cpp b12977, commit `1579b0254` | Load the GGUF tensor layout used by this release. |
| Device | `CUDA_VISIBLE_DEVICES=2` | Make physical GPU 2 visible to the server. |
| GPU layers | `-ngl 99` | Request GPU placement for all available model layers up to this limit. |
| Context | `-c 4096` | Allow 4,096 tokens for instructions, schema, question and answer together. |
| Slots | `-np 1` | Process one generation at a time. |
| Output | `--reasoning off`, temperature 0, maximum 512 tokens | Request SQL only. Reject a truncated answer. |
| Interface | `--no-webui --no-mmproj` | Disable the model web interface and the image projector. |
| Model API | `POST /v1/chat/completions` | Receive a system message and a user message. |
| MCP input | 1 to 1,000 characters after trimming | Reject an empty or oversized question. |
| Timeouts | HTTPX 90 s, browser 100 s per MCP request | Report a failed request to the user. |

The [launcher](../start_model.sh) sets the model options. [text_to_sql.py](../text_to_sql.py) builds each request. [serve.py](../serve.py) provides static files and the translation tool. The browser calls `initialize`, `notifications/initialized` and `tools/call` in that order. The tool accepts an object such as `{"question":"How many wellbores are there?"}`. It returns SQL text.

## Test the installation

Use a second local terminal. The test requires Node.js, Google Chrome and internet access for the viewer libraries. The Chrome test uses SwiftShader for WebGL.

1. Install the test dependencies if necessary.

   ```sh
   (cd tools && npm install)
   ```

2. Run the browser test.

   ```sh
   CHECK_LLM=1 node tools/check_app.mjs
   ```

3. Compare the results with the table.

| Test | Expected result |
| --- | ---: |
| Wells deeper than 5,000 m TVD | 11 |
| Wellheads within 10 km of A05-01, including A05-01 | 1 |
| Wells with Chalk and Rotliegend tops | 1,679 |
| Gas samples with analysis more than 30 days after sampling | 96 |
| Gas samples collected since 2000 | 7 |
| Chalk intervals thicker than 300 m vertically | 2,608 |
| Rock-Eval TOC readings below 0.5% | 1,012 |
| Wells below 3,500 m NAP with less than 4,000 m along hole at the same station | 736 |
| Wells with more than 100 stations and fewer than 20 path vertices | One total of 1,817 |

The [50-question test](LLAMA_CPP.md) compares result values and map coordinates. Use it after a prompt or model change. The browser test also checks all 30 saved questions, manual SQL, presets and map controls.

## Reconnect the tunnel

Use this procedure only if the remote service is healthy and the local port is free.

1. Check the remote service.

   ```sh
   ssh gc1 'curl -fsS http://127.0.0.1:18103/health'
   ```

2. Check the local port.

   ```sh
   lsof -nP -iTCP:18103 -sTCP:LISTEN
   ```

3. Start the tunnel.

   ```sh
   ssh -fN -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
     -L 127.0.0.1:18103:127.0.0.1:18103 gc1
   ```

4. Repeat [Verify the model](#verify-the-model).

## Fault isolation

| Symptom | Check | Action |
| --- | --- | --- |
| Local connection refused | Remote health endpoint | Reconnect the tunnel if the remote service is healthy. |
| Remote connection refused | `ssh gc1 'tail -40 ~/nlog-qwen38-q8.log'` | Correct the reported file, CUDA or port error before restart. |
| Address already in use | Local `lsof` and remote `ss` | Identify the listener. Do not start a second server on the same port. |
| Missing SSM tensor | `ssh gc1 '/opt/dlami/nvme/nlog-gguf/bin12977/llama-server --version'` | Use build 12977. The September build failed to load this GGUF release. |
| Manual SQL works but translation fails | Server on port 8765 | Use `uv run serve.py` for MCP support. |
| Unknown column | Schema in the current Parquet files | Restart the local server after export. |
| Query too long | Generated answer reached 512 tokens | Ask for one result at a time. |
| Valid SQL gives a wrong total | Outer query and join keys | Apply the [review checks](TEXT_TO_SQL.md#review-the-sql). |

## Restore the files

[EC2 instance storage](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-store-lifetime.html) can lose its contents on stop, hibernation or termination. A reboot retains the data. Keep the source URLs and checksums outside the instance. These instructions assume that the NVIDIA driver, CUDA runtime and Hugging Face CLI are available. Run the following commands on GC1 in a Bash shell.

1. Verify the NVMe mount.

   ```sh
   mountpoint /opt/dlami/nvme
   ```

   Stop if this check fails. A download to the root volume can fill it.

2. Create the installation directory.

   ```sh
   mkdir -p /opt/dlami/nvme/nlog-gguf/bin12977
   ```

3. Change to the installation directory.

   ```sh
   cd /opt/dlami/nvme/nlog-gguf
   ```

4. Download the [pinned weights](https://huggingface.co/ggml-org/Qwen3.8-27B-GGUF/tree/04022f64f79dd60cc01a1916a0021683f6bf5a06).

   ```sh
   hf download ggml-org/Qwen3.8-27B-GGUF Qwen3.8-27B-Q8_0.gguf \
     --revision 04022f64f79dd60cc01a1916a0021683f6bf5a06 --local-dir .
   ```

5. Download the [CUDA server archive](https://github.com/ggml-org/llama.cpp/releases/tag/b12977).

   ```sh
   curl -fLO https://github.com/ggml-org/llama.cpp/releases/download/b12977/llama-b12977-bin-ubuntu-cuda-13.5-x64.tar.gz
   ```

6. Verify both files.

   ```sh
   sha256sum -c <<'SUMS'
   33adc1230e22c8b7acfc075e4fdb0f115ce3d396c1494f7b623dea4d672660d7  Qwen3.8-27B-Q8_0.gguf
   2681e4e0c6ce86cd6ff90130b830a8afbeeb8da66ecb31003c22fd9b3e12b043  llama-b12977-bin-ubuntu-cuda-13.5-x64.tar.gz
   SUMS
   ```

   Stop if either checksum fails.

7. Extract the server files.

   ```sh
   tar -xzf llama-b12977-bin-ubuntu-cuda-13.5-x64.tar.gz -C bin12977 --strip-components=1
   ```

8. Repeat [Start the model](#start-the-model) from the local terminal.

## Return to vLLM BF16

Use this procedure only if Q8_0 fails the acceptance checks. It requires the earlier BF16 snapshot and the vLLM environment on GC1. The launcher in the repository continues to select Q8_0.

1. Check that GPU 0 is available.

   ```sh
   ssh gc1 'nvidia-smi -i 0'
   ```

2. Start the [historical q3 service](BENCHMARK.md#reproduction) on GC1 port 18105 with GPU 0 only.

3. Check its health.

   ```sh
   ssh gc1 'curl -fsS http://127.0.0.1:18105/health'
   ```

4. Identify the Q8_0 process on GC1.

   ```sh
   ssh gc1 'ss -ltnp | grep :18103'
   ```

5. Inspect the command for the reported process ID.

   ```sh
   ssh gc1 'ps -p PID -o args='
   ```

   Replace `PID` with the process ID. Continue only if the command names the NLOG Q8_0 file and port 18103.

6. Stop that process.

   ```sh
   ssh gc1 'kill -TERM PID'
   ```

7. Confirm that local port 18103 is free.

   ```sh
   lsof -nP -iTCP:18103 -sTCP:LISTEN
   ```

   The original launcher tunnel closes with the process. A separately started tunnel can remain open.

8. Forward local port 18103 to the BF16 service.

   ```sh
   ssh -fN -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
     -L 127.0.0.1:18103:127.0.0.1:18105 gc1
   ```

9. Repeat [Test the installation](#test-the-installation).
