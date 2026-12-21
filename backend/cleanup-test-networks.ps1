param([switch]$Apply)
$ErrorActionPreference='Stop'
$compose=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'compose.yml')).Path
# Never look at or stop the integration project, default demo, or third parties.
# Only generated isolated verification project names and Compose default networks.
$pattern='^medislot-be(?:02-(?:ranking|late)|03|04|05|06|07|21-(?:upgrade|hosted))-[0-9a-f]{8}$'
function Test-StoppedVerificationProject([string]$project){
    if($project -cnotmatch $pattern){return $false}
    $containerIds=@(docker ps -aq --filter "label=com.docker.compose.project=$project")
    if($LASTEXITCODE-ne 0){throw "Cannot list containers of $project."}
    foreach($containerId in $containerIds){
        # Avoid nested quotes inside Go templates: Windows PowerShell 5.1
        # strips those quotes when invoking docker.exe. Inspect only required
        # state and labels, never the container environment or credentials.
        $status=docker inspect --type container --format '{{.State.Status}}' $containerId
        if($LASTEXITCODE-ne 0){throw "Cannot inspect state of $containerId."}
        $labelsJson=docker inspect --type container --format '{{json .Config.Labels}}' $containerId
        if($LASTEXITCODE-ne 0){throw "Cannot inspect labels of $containerId."}
        $labels=$labelsJson|ConvertFrom-Json
        if($status -cnotin @('exited','created') -or
            $labels.'com.docker.compose.project' -cne $project -or
            $labels.'com.docker.compose.service' -cnotin @('api','db')){return $false}
    }
    return $true
}
$networkIds=@(docker network ls --filter 'label=com.docker.compose.project' --format '{{.ID}}')
if($LASTEXITCODE-ne 0){throw 'Cannot list Docker networks.'}
$eligible=@()
foreach($network in $networkIds){
    $json=docker network inspect $network --format '{{json .Labels}}'
    if($LASTEXITCODE-ne 0){throw "Cannot inspect network $network."}
    $labels=$json|ConvertFrom-Json
    $project=$labels.'com.docker.compose.project'
    if($project -cnotmatch $pattern -or $labels.'com.docker.compose.network'-ne 'default'){continue}
    if(!(Test-StoppedVerificationProject $project)){Write-Host "SKIP $project (active or unexpected containers)";continue}
    $eligible+= $project
}
$eligible=@($eligible|Sort-Object -Unique)
if(!$eligible.Count){Write-Host 'No stopped isolated verification projects found.';return}
Write-Host 'Stopped isolated verification projects eligible for network cleanup:'
$eligible|ForEach-Object {Write-Host "  $_"}
if(!$Apply){Write-Host 'Preview only. Run again with -Apply to remove stopped containers and their default networks; preserve images and named volumes.';return}
foreach($project in $eligible){
    # Recheck just before down. Do not use -v, --rmi, --remove-orphans, or prune.
    if(!(Test-StoppedVerificationProject $project)){Write-Warning "Skipped changed project $project";continue}
    docker compose -p $project -f $compose down
    if($LASTEXITCODE-ne 0){throw "Network cleanup failed for $project."}
}
Write-Host 'Cleanup complete. All named DB volumes and API images preserved.' -ForegroundColor Green
