[CmdletBinding()]
param([switch]$Build)

$ErrorActionPreference = 'Stop'
function Invoke-Checked($Executable) {
    & $Executable @args
    if ($LASTEXITCODE -ne 0) { throw "$Executable $args failed ($LASTEXITCODE)" }
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    # Check whitespace across the tracked source tree, even in shallow clones.
    Invoke-Checked git -c core.whitespace=cr-at-eol diff --check 4b825dc642cb6eb9a060e54bf8d69288fbee4904 -- '*.ts' '*.tsx' '*.mjs' '*.css' '*.json' '*.dart' '*.yaml' '*.yml' '*.ps1'
    Invoke-Checked pnpm dlx prettier@3.6.2 --check --end-of-line auto --no-semi --single-quote --print-width 100 --arrow-parens avoid tooling/check.ts tests/pipeline.test.ts .github/workflows/check.yml
    Invoke-Checked pnpm dlx oxlint@1.50.0 --deny correctness apps/web/src apps/api contracts tests packages tooling vitest.config.ts
    Invoke-Checked node tooling/check.ts
    Invoke-Checked pnpm test
    Invoke-Checked pnpm audit

    Push-Location apps/mobile
    try {
        Invoke-Checked flutter pub get --enforce-lockfile
        Invoke-Checked dart format --output=none --set-exit-if-changed lib test
        Invoke-Checked flutter analyze --no-pub
        Invoke-Checked flutter test --no-pub
    } finally { Pop-Location }

    if ($Build) {
        # Until the API has an entry point, compile and execute a Fastify startup smoke test.
        New-Item -ItemType Directory -Force apps/api/dist | Out-Null
        @"
import Fastify from 'fastify'
const api = Fastify()
await api.ready()
await api.close()
"@ | Set-Content apps/api/dist/smoke.mts
        Invoke-Checked pnpm exec tsc --ignoreConfig --module nodenext --strict --skipLibCheck apps/api/dist/smoke.mts
        Invoke-Checked node apps/api/dist/smoke.mjs
        Invoke-Checked pnpm --dir apps/web exec next build
        Push-Location apps/mobile
        try { Invoke-Checked flutter build apk --debug --no-pub }
        finally { Pop-Location }
    }
} finally { Pop-Location }
