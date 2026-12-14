#!/bin/sh
# Keep both ends of the model tunnel on loopback.
set -eu
ssh -f -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L 127.0.0.1:18103:127.0.0.1:18103 gc1 '
  set -eu
  umask 077
  mountpoint -q /opt/dlami/nvme
  cd /opt/dlami/nvme/nlog-gguf
  export CUDA_VISIBLE_DEVICES=2
  exec ./bin12977/llama-server -m Qwen3.8-27B-Q8_0.gguf -ngl 99 -c 4096 -np 1 \
    --no-webui --cors-origins localhost --no-mmproj --reasoning off --alias q3 \
    --host 127.0.0.1 --port 18103 > ~/nlog-qwen38-q8.log 2>&1'
