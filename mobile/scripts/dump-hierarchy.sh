#!/usr/bin/env bash
# Diagnostics: prints the labels Maestro sees on key screens (runs in CI when mobile tests fail).
for s in ${SCREENS:-product login_typed lockedout}; do
  echo "===== SCREEN $s ====="
  maestro test "mobile/diagnostics/$s.yaml" > /dev/null 2>&1 || echo "(flow $s failed)"
  maestro hierarchy 2>/dev/null > /tmp/h.json || echo "(hierarchy failed)"
  python3 - /tmp/h.json <<'PY'
import json, sys
t = open(sys.argv[1]).read(); t = t[t.find('{'):]
d = json.loads(t)
def w(n):
    a = n.get('attributes', {})
    v = {k: a[k] for k in ('accessibilityText', 'text', 'resource-id', 'hintText') if a.get(k)}
    if v: print(json.dumps(v))
    for c in n.get('children', []): w(c)
w(d)
PY
done
