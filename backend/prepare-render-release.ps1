# Run in the developer's PowerShell (not a read-only Git sandbox).
# Commits the approved backend/contract/deployment changes and merges the
# frontend into a new release branch; never changes main or pushes.
param([string]$GitExecutable)
$ErrorActionPreference='Stop'
$backendRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$parent=Split-Path $backendRoot -Parent
$frontendRoot=(Resolve-Path -LiteralPath (Join-Path $parent 'medislot-claude')).Path
$release=Join-Path $parent 'medislot-render'
$git=Get-Command git.exe -ErrorAction SilentlyContinue
$candidates=@($GitExecutable,$git.Source,
    "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe",
    "$env:ProgramFiles\Git\cmd\git.exe",
    "${env:ProgramFiles(x86)}\Git\cmd\git.exe",
    "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd\git.exe",
    'C:\Users\gmolina.ext\AppData\Local\Programs\Git\cmd\git.exe',
    'C:\Users\gmolina.ext\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd\git.exe')
$gitPath=$candidates|Where-Object {$_ -and (Test-Path -LiteralPath $_ -PathType Leaf -ErrorAction SilentlyContinue)}|Select-Object -First 1
if(!$gitPath){throw 'No accessible git.exe found. Install Git for Windows for this user or supply -GitExecutable.'}
Write-Host "Using Git: $gitPath"
function RunGit([string]$repo,[string[]]$arguments){
    & $gitPath -C $repo -c "safe.directory=$repo" @arguments
    if($LASTEXITCODE-ne 0){throw "Git command failed: $($arguments[0]). Inspect output before continuing."}
}
if((RunGit $backendRoot @('branch','--show-current'))-ne 'feat/codex-backend'){throw 'Unexpected backend branch.'}
if((RunGit $frontendRoot @('branch','--show-current'))-ne 'feat/claude-frontend'){throw 'Unexpected frontend branch.'}
if(Test-Path -LiteralPath $release){throw "Release worktree already exists: $release. Inspect before proceeding."}
if(RunGit $backendRoot @('branch','--list','release/render')){throw 'Release branch already exists; inspect before proceeding.'}
foreach($name in 'openapi.yaml','README.md'){
    if((Get-FileHash -LiteralPath "$backendRoot\contracts\$name").Hash-ne (Get-FileHash -LiteralPath "$frontendRoot\contracts\$name").Hash){throw "Contract mismatch: $name"}
}
$frontChanges=@(RunGit $frontendRoot @('status','--porcelain'))
if(@($frontChanges|Where-Object{$_ -notmatch '^ M contracts/(README\.md|openapi\.yaml)$'}).Count){throw 'Frontend has changes beyond approved synchronized contract.'}
RunGit $backendRoot @('add','--','backend','contracts','Dockerfile.hosted','.dockerignore','render.yaml','docs/DEPLOY_RENDER.md')
RunGit $backendRoot @('diff','--cached','--check')
RunGit $backendRoot @('diff','--cached','--stat')
RunGit $backendRoot @('commit','-m','feat(backend): clinical workflow BE-06 to BE-11 and hosted demo configuration')
RunGit $backendRoot @('worktree','add','-b','release/render',$release,'feat/codex-backend')
# Both histories touched the contract; the byte-identical synchronized v1.2
# in the working trees was checked above. Preserve the backend canonical copy.
& $gitPath -C $release -c "safe.directory=$release" merge --no-ff --no-commit feat/claude-frontend
$mergeExit=$LASTEXITCODE
$unmerged=@(RunGit $release @('diff','--name-only','--diff-filter=U'))
if(@($unmerged|Where-Object{$_ -notin @('contracts/README.md','contracts/openapi.yaml')}).Count){throw 'Unexpected merge conflict. Inspect release worktree; do not push.'}
if($mergeExit-ne 0 -and !$unmerged.Count){throw 'Merge failed without contract conflicts. Inspect output.'}
RunGit $release @('restore','--source=HEAD','--staged','--worktree','--','contracts/README.md','contracts/openapi.yaml')
RunGit $release @('diff','--cached','--check')
RunGit $release @('commit','-m','release: integrate validated frontend and backend for Render demo')
RunGit $release @('status','--short','--branch')
Write-Host "Release worktree created: $release. No push performed. Run Docker build and test before publishing." -ForegroundColor Green
