#!/usr/bin/env bash
# Downloads release APKs of the real open-source Android apps under mobile/real-apps.
# Needs GH_TOKEN (the workflow's GITHUB_TOKEN is enough; the repos are public).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)/apps"
mkdir -p "$DIR"

# Fossify Calculator: github.com/FossifyOrg/Calculator (package org.fossify.math)
REPO="FossifyOrg/Calculator"
TAG="${FOSSIFY_CALCULATOR_TAG:-$(gh release view --repo "$REPO" --json tagName -q .tagName)}"
echo "Fossify Calculator release: $TAG"
gh release view "$TAG" --repo "$REPO" --json assets -q '.assets[].name'
ASSET="$(gh release view "$TAG" --repo "$REPO" --json assets -q '.assets[].name' | grep -i '\.apk$' | grep -iv 'gplay' | head -1)"
gh release download "$TAG" --repo "$REPO" --pattern "$ASSET" --output "$DIR/fossify-calculator.apk" --clobber
echo "Downloaded $ASSET -> $DIR/fossify-calculator.apk"
