param([switch]$Apply)
$ErrorActionPreference='Stop'
$compose=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'compose.yml')).Path
# Never look at or stop the integration project, default demo, or third parties.
# Only generated isolated verification project names and Compose default networks.
$pattern='^medislot-be(?:02-(?:ranking|late)|03|04|05|06|07)-[0-9a-f]{8}$'
$networkIds=@(docker network ls --filter 'label=com.docker.compose.project' --format '{{.ID}}')
if($LASTEXITCODE-ne 0){throw 'Cannot list Docker networks.'}
$eligible=@()
foreach($network in $networkIds){
    $json=docker network inspect $network --format '{{json .Labels}}'
    if($LASTEXITCODE-ne 0){throw "Cannot inspect network $network."}
    $labels=$json|ConvertFrom-Json
    $project=$labels.'com.docker.compose.project'
    if($project -cnotmatch $pattern -or $labels.'com.docker.compose.network'-ne 'default'){continue}
    $rows=@(docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.State}}|{{.Label "com.docker.compose.service"}}')
    if($LASTEXITCODE-ne 0){throw "Cannot inspect containers of $project."}
    $unsafe=@($rows|Where-Object {$_ -cnotmatch '^(exited|created)\|(api|db)$'})
    if($unsafe.Count){Write-Host "SKIP $project (active or unexpected containers)";continue}
    $eligible+= $project
}
$eligible=@($eligible|Sort-Object -Unique)
if(!$eligible.Count){Write-Host 'No stopped isolated verification projects found.';return}
Write-Host 'Stopped isolated verification projects eligible for network cleanup:'
$eligible|ForEach-Object {Write-Host "  $_"}
if(!$Apply){Write-Host 'Preview only. Run again with -Apply to remove stopped containers and their default networks; preserve images and named volumes.';return}
foreach($project in $eligible){
    # Recheck just before down. Do not use -v, --rmi, --remove-orphans, or prune.
    $rows=@(docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.State}}|{{.Label "com.docker.compose.service"}}')
    if($LASTEXITCODE-ne 0){throw "Cannot recheck $project."}
    if(@($rows|Where-Object {$_ -cnotmatch '^(exited|created)\|(api|db)$'}).Count){Write-Warning "Skipped changed project $project";continue}
    docker compose -p $project -f $compose down
    if($LASTEXITCODE-ne 0){throw "Network cleanup failed for $project."}
}
Write-Host 'Cleanup complete. All named DB volumes and API images preserved.' -ForegroundColor Green
