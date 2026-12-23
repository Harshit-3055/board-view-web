#!/bin/zsh
# Copies the catalog, projects, artwork and test answers from the iPhone app.
# Usage: tools/sync-from-app.sh "/path/to/Board View"
set -eu
web="${0:A:h:h}"
app="${1:-$HOME/Desktop/Board View}/Board View"
out="$(mktemp -d "${TMPDIR:-/tmp}/boardview-web.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
mkdir -p "$web/data" "$web/public/art" "$web/public/pinouts" "$web/tests/fixtures"
cp "$app/Resources/Boards.json" "$app/Resources/Projects.json" "$web/data/"
cp "$app/Resources/class_names.json" "$web/data/class-names.json"
cp "$app"/Resources/Pinouts/*.pdf "$web/public/pinouts/"
xcrun swiftc -parse-as-library -module-cache-path "$out/a" "$app/Design/PrintedCircuit.swift" "$app/Design/ModuleArt.swift" "$web/tools/art.swift" -o "$out/art" &
xcrun swiftc -parse-as-library -module-cache-path "$out/b" "$app"/Library/{Catalog,HeaderMap,PinLayout,PinRoles}.swift "$app"/Build/{Project,Controller,Sketch,Wiring,Gemini,Wokwi,Guidance}.swift "$web/tools/export.swift" -o "$out/export" &
wait
"$out/art" "$app/Resources/Boards.json" "$web/public/art" "$web/data/art-sizes.json"
"$out/export" "$app/Resources" "$web"
