# Liga ou desliga o bot junto com o Windows: cria (ou apaga) um atalho na pasta "Inicializar" do usuário,
# que abre o INICIAR-WINDOWS.bat minimizado quando a pessoa entra no Windows.
# Uso normal: dois cliques em LIGAR-COM-O-WINDOWS.bat (cada vez alterna entre ligado e desligado).
# Opções: -Ligar, -Desligar (força um dos dois) e -SemPausa (não espera Enter no final).
param([switch]$Ligar, [switch]$Desligar, [switch]$SemPausa)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$raiz = Split-Path -Parent $PSScriptRoot
$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'بوت ملصقات بالصوت.lnk'
$existe = Test-Path -LiteralPath $atalho

if ($Desligar -or ($existe -and -not $Ligar)) {
  if ($existe) { Remove-Item -LiteralPath $atalho -Force }
  Write-Host "`nتم: البوت مش هيفتح لوحده مع ويندوز تاني." -ForegroundColor Yellow
  Write-Host 'عشان ترجّعه، دوس دبل كليك على LIGAR-COM-O-WINDOWS.bat.'
} else {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($atalho)
  $link.TargetPath = Join-Path $raiz 'INICIAR-WINDOWS.bat'
  $link.WorkingDirectory = $raiz
  $link.WindowStyle = 7  # minimizado
  $link.Description = 'بيشغّل بوت ملصقات بالصوت لواتساب'
  $link.Save()
  Write-Host "`nتم: البوت هيفتح لوحده (مصغّر في شريط المهام) كل مرة تدخل ويندوز." -ForegroundColor Green
  Write-Host 'عشان تلغي، دوس دبل كليك على LIGAR-COM-O-WINDOWS.bat تاني.'
}
if (-not $SemPausa) { Read-Host "`nاضغط Enter عشان تقفل" | Out-Null }
