param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$resolvedOutput = (Resolve-Path -LiteralPath $OutputDirectory).Path
$speechVoice = New-Object -ComObject SAPI.SpVoice
$questions = @('What is the current Strategy cash balance?', 'Why was the latest bot action skipped?')
for ($questionIndex = 0; $questionIndex -lt $questions.Count; $questionIndex++) {
    $speechFile = New-Object -ComObject SAPI.SpFileStream
    $speechFile.Format.Type = 22
    $speechFile.Open((Join-Path $resolvedOutput "question-$questionIndex.wav"), 3, $false)
    try {
        $speechVoice.AudioOutputStream = $speechFile
        [void]$speechVoice.Speak($questions[$questionIndex])
    } finally { $speechFile.Close() }
}
Write-Output 'Generated two synthetic spoken test questions with installed Windows SAPI.'
