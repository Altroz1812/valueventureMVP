param([string]$ProjectRoot = 'D:\valuatoinmultipleintegrations')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $ProjectRoot
$branch = (& git branch --show-current | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $branch -ne 'deploy/native-vercel-r1') { throw 'Switch to deploy/native-vercel-r1 before applying this diagnostic. Do not run on main.' }
foreach ($file in @('nitro.config.ts','vercel.json','package.json')) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing expected file: $file" }
}
$nitro = Get-Content -LiteralPath 'nitro.config.ts' -Raw
if ($nitro -notmatch 'noExternals:\s*\["tslib"\]' -or $nitro -notmatch 'traceDeps:\s*\["!tslib"\]') { throw 'Native branch configuration differs from reviewed DEP-R1. No files changed.' }
$pkg = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
if ($pkg.scripts.build -ne 'vite build') { throw 'Unexpected build script. No files changed.' }
$vc = Get-Content -LiteralPath 'vercel.json' -Raw | ConvertFrom-Json
if ($vc.framework -ne 'tanstack-start' -or $vc.buildCommand -notin @('npm run build','npm run build && node scripts/verify-vercel-output.cjs')) { throw 'Unexpected Vercel configuration. No files changed.' }
$utf8 = [System.Text.UTF8Encoding]::new($false)
$backup = Join-Path ([System.IO.Path]::GetTempPath()) ('VP-DEP-R2-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item -LiteralPath 'nitro.config.ts','vercel.json' -Destination $backup
if (Test-Path -LiteralPath 'scripts/verify-vercel-output.cjs') { Copy-Item -LiteralPath 'scripts/verify-vercel-output.cjs' -Destination $backup }
$js = @'
'use strict';
// DEP-R2: inspect the final Nitro artifact, without editing it.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const root = path.resolve(process.argv[2] || process.cwd());
const output = path.join(root, '.vercel/output');
const fn = path.join(output, 'functions/__server.func');
function json(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function check() {
  console.log('DEP-R2 START: inspecting generated function');
  console.log('DEP-R2 Node: ' + process.version);
  const manifest = json(path.join(output, 'config.json'));
  if (manifest.version !== 3) throw new Error('Expected Vercel Build Output API v3');
  const config = json(path.join(fn, '.vc-config.json'));
  if (!/^nodejs\d+\.x$/.test(config.runtime) || typeof config.handler !== 'string') throw new Error('Expected a Node.js function with a handler');
  const handler = path.resolve(fn, config.handler);
  if (!handler.startsWith(fn + path.sep) || !fs.existsSync(handler)) throw new Error('Invalid or missing function handler');
  console.log('DEP-R2 runtime: ' + config.runtime + '; handler: ' + config.handler);
  const importer = path.join(fn, '_libs/supabase__functions-js.mjs');
  const found = fs.existsSync(importer);
  console.log('DEP-R2 Supabase Functions chunk: ' + (found ? 'present' : 'not present under original name'));
  const pkg = path.join(fn, 'node_modules/tslib/package.json');
  console.log('DEP-R2 function-local tslib: ' + (fs.existsSync(pkg) ? json(pkg).version : 'absent'));
  // Report bare imports in the known failing chunk, not its full contents.
  if (found) {
    const s = fs.readFileSync(importer, 'utf8');
    const bare = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"]tslib(?:\/[^'"]*)?['"]/.test(s);
    console.log('DEP-R2 known chunk bare tslib reference: ' + bare);
  }
  // Copy only the function out of the project to prevent parent node_modules from masking missing dependencies.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-dep-r2-'));
  try {
    const isolated = path.join(temp, 'function');
    fs.cpSync(fn, isolated, {recursive:true, dereference:true});
    const child = `const targets = JSON.parse(process.argv[1]);\nfor (const target of targets) { await import(target); console.log('DEP-R2 PASS: isolated module ' + new URL(target).pathname.split('/').pop()); }`;
    const targets = [found ? path.join(isolated, '_libs/supabase__functions-js.mjs') : null, path.join(isolated, path.relative(fn, handler))].filter(Boolean).map(p => pathToFileURL(p).href);
    const result = spawnSync(process.execPath, ['--input-type=module','-e',child,JSON.stringify(targets)], {cwd:isolated, env:{...process.env, NODE_PATH:'', NODE_OPTIONS:''}, stdio:'inherit', timeout:60000});
    if (result.error || result.status !== 0) throw new Error('Isolated function import failed: ' + (result.error?.message || result.status));
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
  console.log('DEP-R2 PASS: generated Vercel function imports successfully outside the project');
}
try { check(); } catch(e) { console.error('DEP-R2 FAIL: ' + e.message); process.exitCode=1; }
'@
$conf = @'
import type { NitroConfig } from "nitro/types";

console.log("DEP-R2: nitro.config.ts loaded");

export default {
  noExternals: ["tslib"],
  traceDeps: ["!tslib"],
  hooks: {
    "rollup:before": (nitro) => {
      console.log("DEP-R2 effective noExternals:", JSON.stringify(nitro.options.noExternals));
      console.log("DEP-R2 effective traceDeps:", JSON.stringify(nitro.options.traceDeps));
    },
  },
} satisfies NitroConfig;
'@
$vc.buildCommand = 'npm run build && node scripts/verify-vercel-output.cjs'
New-Item -ItemType Directory -Path 'scripts' -Force | Out-Null
[System.IO.File]::WriteAllText((Join-Path $PWD 'scripts/verify-vercel-output.cjs'), $js, $utf8)
[System.IO.File]::WriteAllText((Join-Path $PWD 'nitro.config.ts'), $conf + "`n", $utf8)
[System.IO.File]::WriteAllText((Join-Path $PWD 'vercel.json'), ($vc | ConvertTo-Json -Depth 20) + "`n", $utf8)
& node --check scripts/verify-vercel-output.cjs
if ($LASTEXITCODE -ne 0) { throw 'Diagnostic script syntax check failed.' }
Write-Host "DEP-R2 diagnostic installed. Backup: $backup"
Write-Host 'No build, commit, push or deploy has been run.'
& git diff --stat
