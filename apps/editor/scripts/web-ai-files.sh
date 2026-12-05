#!/usr/bin/env bash
# ブラウザ版（Artifact）の AI 機能の部品を、ページの隣の ai/ に置くために集める（dist-web-ai/ai/）。
# Artifact のページは外のサイトから読めない（connect-src が自分だけ）ので、同じ場所に置いて「インストール」で取ってくる。
# モデルは拡張子 .wasm で置く（Artifact は決まった種類のファイルしか置けないため。中身は ONNX のまま）。
# 公開：Artifact の files に { "ai/<名前>": "apps/editor/dist-web-ai/ai/<名前>" } を足す
set -euo pipefail
ORT=1.22.0
D="$(cd "$(dirname "$0")/.." && pwd)/dist-web-ai/ai"
mkdir -p "$D"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
(cd "$T" && npm pack -q "onnxruntime-web@$ORT" >/dev/null && tar xzf "onnxruntime-web-$ORT.tgz")
for f in ort.wasm.min.mjs ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm; do cp "$T/package/dist/$f" "$D/$f"; done
Z=https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models
curl -fsSL -o "$D/hseg.onnx.wasm" "$Z/human_segmentation_pphumanseg/human_segmentation_pphumanseg_2023mar.onnx"
curl -fsSL -o "$D/yunet.onnx.wasm" "$Z/face_detection_yunet/face_detection_yunet_2023mar.onnx"
# webAi.ts の CAT と同じ SHA-256 か確かめる
(cd "$D" && sha256sum -c <<SUM
71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4  ort-wasm-simd-threaded.wasm
552d8a984054e59b5d773d24b9b12022b22046ceb2bbc4c9aaeaceb36a9ddf24  hseg.onnx.wasm
8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4  yunet.onnx.wasm
SUM
)
ls -la "$D"
