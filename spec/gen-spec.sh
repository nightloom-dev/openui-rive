#!/usr/bin/env bash
# Generates spec/openui-library.json from openuiLibrary (root Stack). React and @openuidev/* are installed only in a temp directory.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm init -y >/dev/null
DO_NOT_TRACK=1 npm i --silent --no-audit --no-fund --save-exact \
  react@19.3.1 react-dom@19.3.1 @openuidev/react-ui@0.20.6 @openuidev/cli@0.6.5 >/dev/null
echo 'export { openuiLibrary as library } from "@openuidev/react-ui/genui-lib";' > lib.ts
npx openui generate lib.ts --spec --no-telemetry --no-interactive --out raw.json >/dev/null
# Deterministic output: components and $defs in library order, 2-space indent, trailing newline.
node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify(JSON.parse(fs.readFileSync("raw.json","utf8")),null,2)+"\n")' "$root/spec/openui-library.json"
