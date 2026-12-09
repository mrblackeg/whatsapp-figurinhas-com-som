# Instalador e inicializador de 1 clique para Windows.
# Confere/instala Node.js e FFmpeg (via winget), instala as dependências, cria o .env e liga o bot.
# Sem winget (Windows antigo, LTSC, "lite", Instalador de Aplicativo removido) ou se ele falhar, baixa as versões
# portáteis dos sites oficiais para %LOCALAPPDATA%\figurinhas-com-som, sem pedir administrador.
# Uso normal: dar dois cliques em INICIAR-WINDOWS.bat. Para só preparar (sem ligar): -SoPreparar
param([switch]$SoPreparar)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location (Split-Path -Parent $PSScriptRoot)

function Escrever-Passo($texto) { Write-Host "`n>> $texto" -ForegroundColor Cyan }
function Escrever-Ok($texto) { Write-Host "   OK: $texto" -ForegroundColor Green }
function Escrever-Aviso($texto) { Write-Host "   $texto" -ForegroundColor Yellow }
function Parar-Com-Erro($texto) {
  Write-Host "`n$texto" -ForegroundColor Red
  if (-not $SoPreparar) { Read-Host "`nاضغط Enter عشان تقفل" | Out-Null }
  exit 1
}
# Windows 10 antigo ainda oferece TLS 1.0 por padrão, e os sites de download recusam.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
# Pasta das versões portáteis (fora da pasta do bot: sobrevive a baixar o ZIP de novo e a atualização não mexe).
$Ferramentas = Join-Path $env:LOCALAPPDATA 'figurinhas-com-som'
function Pastas-Portateis {
  @("$Ferramentas\node", "$Ferramentas\ffmpeg\bin", "$Ferramentas\yt-dlp") | Where-Object { Test-Path -LiteralPath $_ }
}
function Atualizar-Path {
  $env:Path = (@(Pastas-Portateis) + [Environment]::GetEnvironmentVariable('Path', 'Machine') + [Environment]::GetEnvironmentVariable('Path', 'User')) -join ';'
}
function Tem-Comando($nome) { [bool](Get-Command $nome -ErrorAction SilentlyContinue) }
# Põe a pasta no PATH do usuário (sem administrador), para o "npm start" funcionar também fora deste instalador.
# Lê e grava o valor cru do registro: o [Environment] expandiria os %VARIAVEIS% que já estão lá.
function Guardar-No-Path($pasta) {
  try {
    $chave = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
    $atual = [string]$chave.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    if (($atual -split ';') -notcontains $pasta) {
      $chave.SetValue('Path', ((@($pasta) + @($atual -split ';' | Where-Object { $_ })) -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString)
      # Avisa as outras janelas que o PATH mudou (o [Environment] manda esse aviso ao gravar).
      [Environment]::SetEnvironmentVariable('FIGURINHAS_PATH_MUDOU', '1', 'User')
      [Environment]::SetEnvironmentVariable('FIGURINHAS_PATH_MUDOU', $null, 'User')
    }
    $chave.Close()
  } catch { }
}
# O winget às vezes está no Windows, mas não registrado para este usuário: o próprio Windows registra.
function Ativar-Winget {
  if (Tem-Comando 'winget') { return $true }
  try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop } catch { }
  $apps = "$env:LOCALAPPDATA\Microsoft\WindowsApps"
  if ((Test-Path -LiteralPath "$apps\winget.exe") -and (($env:Path -split ';') -notcontains $apps)) { $env:Path = "$env:Path;$apps" }
  return (Tem-Comando 'winget')
}
function Instalar-Com-Winget($id, $nome) {
  if (-not (Ativar-Winget)) { Escrever-Aviso "ويندوز ده مفيهوش winget؛ هنزّل $nome من الموقع الرسمي على طول."; return }
  Escrever-Aviso "بثبّت $nome (ممكن يطلب إذن ويندوز)..."
  winget install -e --id $id --accept-package-agreements --accept-source-agreements --silent
  Atualizar-Path
}
function Baixar-Texto($url) {
  $conteudo = (Invoke-WebRequest -Uri $url -UseBasicParsing -UserAgent 'figurinhas-com-som-instalador').Content
  if ($conteudo -is [byte[]]) { $conteudo = [Text.Encoding]::UTF8.GetString($conteudo) }
  return [string]$conteudo
}
function Baixar($url, $destino) {
  Invoke-WebRequest -Uri $url -OutFile $destino -UseBasicParsing -UserAgent 'figurinhas-com-som-instalador'
}
# Confere o arquivo baixado com a soma publicada no mesmo site (a linha "<sha256>  <nome>" ou só o sha256).
function Conferir-Sha256($arquivo, $somas, $nome) {
  $linha = ($somas -split "`n") | Where-Object { $_.Trim() -and (-not $nome -or $_ -match "\s\*?$([regex]::Escape($nome))\s*$") } | Select-Object -First 1
  $esperado = if ($linha) { ($linha.Trim() -split '\s+')[0] } else { '' }
  $real = (Get-FileHash -LiteralPath $arquivo -Algorithm SHA256).Hash
  if (-not $esperado -or $real -ne $esperado.ToUpper()) { throw 'الملف اللي نزل مش مطابق (SHA-256 مختلف)' }
}
# Extrai um .zip e deixa o conteúdo da pasta de dentro em $destino (substituindo a versão anterior).
function Extrair-Zip($zip, $destino) {
  $tmp = "$destino.novo"
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
  Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
  $dentro = Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1
  if (Test-Path -LiteralPath $destino) { Remove-Item -LiteralPath $destino -Recurse -Force }
  Move-Item -LiteralPath $dentro.FullName -Destination $destino
  Remove-Item -LiteralPath $tmp -Recurse -Force
}
$Arm = $env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'
# Node.js LTS portátil, de nodejs.org, conferido pelo SHASUMS256.txt de lá.
function Baixar-Node-Portatil {
  Escrever-Aviso 'Baixando o Node.js de nodejs.org...'
  New-Item -ItemType Directory -Force $Ferramentas | Out-Null
  $plataforma = if ($Arm) { 'win-arm64' } else { 'win-x64' }
  $lts = (Baixar-Texto 'https://nodejs.org/dist/index.json' | ConvertFrom-Json) |
    Where-Object { $_.lts -and ($_.files -contains "$plataforma-zip") } | Select-Object -First 1
  $nome = "node-$($lts.version)-$plataforma.zip"
  $zip = Join-Path $Ferramentas $nome
  Baixar "https://nodejs.org/dist/$($lts.version)/$nome" $zip
  Conferir-Sha256 $zip (Baixar-Texto "https://nodejs.org/dist/$($lts.version)/SHASUMS256.txt") $nome
  Extrair-Zip $zip "$Ferramentas\node"
  Remove-Item -LiteralPath $zip -Force
  Guardar-No-Path "$Ferramentas\node"
  Atualizar-Path
}
# FFmpeg completo portátil: build "essentials" do gyan.dev (o mesmo autor do pacote do winget), conferido pelo .sha256 de lá.
function Baixar-FFmpeg-Portatil {
  Escrever-Aviso 'بنزّل FFmpeg من gyan.dev (حوالي 100 ميجا، ممكن ياخد وقت)...'
  New-Item -ItemType Directory -Force $Ferramentas | Out-Null
  $url = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
  $zip = Join-Path $Ferramentas 'ffmpeg.zip'
  Baixar $url $zip
  Conferir-Sha256 $zip (Baixar-Texto "$url.sha256") $null
  Extrair-Zip $zip "$Ferramentas\ffmpeg"
  Remove-Item -LiteralPath $zip -Force
  Guardar-No-Path "$Ferramentas\ffmpeg\bin"
  Atualizar-Path
}
# yt-dlp portátil, do GitHub do próprio yt-dlp, conferido pelo SHA2-256SUMS de lá. Opcional: erro aqui não para nada.
function Baixar-YtDlp-Portatil {
  New-Item -ItemType Directory -Force "$Ferramentas\yt-dlp" | Out-Null
  $base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
  $exe = "$Ferramentas\yt-dlp\yt-dlp.exe"
  Baixar "$base/yt-dlp.exe" "$exe.novo"
  Conferir-Sha256 "$exe.novo" (Baixar-Texto "$base/SHA2-256SUMS") 'yt-dlp.exe'
  Move-Item -LiteralPath "$exe.novo" -Destination $exe -Force
  Guardar-No-Path "$Ferramentas\yt-dlp"
  Atualizar-Path
}
Atualizar-Path
# Acha o Node mesmo quando o Windows ainda não pôs a pasta dele no PATH (janela antiga, PATH cheio,
# instalador que não registrou). Também deixa essa pasta na frente do PATH: o npm roda os scripts
# pelo cmd, que procura o "node" de novo e daria "'node' não é reconhecido como um comando interno".
function Achar-Node {
  if (-not (Get-Command node -CommandType Application -ErrorAction SilentlyContinue)) {
    $pasta = @("$env:ProgramFiles\nodejs", "${env:ProgramFiles(x86)}\nodejs", "$env:LOCALAPPDATA\Programs\nodejs", "$env:NVM_SYMLINK") |
      Where-Object { $_ -and (Test-Path -LiteralPath "$_\node.exe") } | Select-Object -First 1
    if ($pasta) { $env:Path = "$pasta;$env:Path" }
  }
  $node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($node) { $env:Path = "$(Split-Path -Parent $node.Source);$env:Path" }
}
function Versao-Node {
  Achar-Node
  if (-not (Tem-Comando 'node')) { return $null }
  try { return [version]((node -v).TrimStart('v')) } catch { return $null }
}

Write-Host '=============================================' -ForegroundColor Green
Write-Host '   ملصقات بالصوت لواتساب' -ForegroundColor Green
Write-Host '=============================================' -ForegroundColor Green

# 1. Node.js 22.12+
Escrever-Passo 'Conferindo o Node.js'
$minimo = [version]'22.12.0'
$versao = Versao-Node
if (-not $versao -or $versao -lt $minimo) {
  if ($versao) { Escrever-Aviso "Node.js $versao قديم (محتاج $minimo أو أحدث)." }
  Instalar-Com-Winget 'OpenJS.NodeJS.LTS' 'Node.js'
  $versao = Versao-Node
  if (-not $versao -or $versao -lt $minimo) {
    try { Baixar-Node-Portatil } catch { Escrever-Aviso "مقدرتش أنزّل Node.js: $($_.Exception.Message)" }
    $versao = Versao-Node
  }
  if (-not $versao -or $versao -lt $minimo) {
    Parar-Com-Erro "مش لاقي Node.js. اعمل ريستارت للكمبيوتر وافتح INICIAR-WINDOWS.bat تاني. لو فضلت المشكلة، نزّل نسخة LTS من https://nodejs.org وثبّتها وشغّله تاني."
  }
}
Escrever-Ok "Node.js $versao"

# 2. FFmpeg com os encoders necessários
Escrever-Passo 'Conferindo o FFmpeg'
function FFmpeg-Completo {
  if (-not (Tem-Comando 'ffmpeg') -or -not (Tem-Comando 'ffprobe')) { return $false }
  $encoders = (ffmpeg -hide_banner -encoders 2>$null) -join "`n"
  return ($encoders -match 'libwebp_anim') -and ($encoders -match 'libopus') -and ($encoders -match 'libx264')
}
if (-not (FFmpeg-Completo)) {
  Instalar-Com-Winget 'Gyan.FFmpeg' 'FFmpeg'
  if (-not (FFmpeg-Completo)) {
    try { Baixar-FFmpeg-Portatil } catch { Escrever-Aviso "مقدرتش أنزّل FFmpeg: $($_.Exception.Message)" }
  }
  if (-not (FFmpeg-Completo)) {
    Parar-Com-Erro "FFmpeg مابقاش متاح. اقفل النافذة دي وافتح INICIAR-WINDOWS.bat تاني (ويندوز ساعات مابيشوفش البرامج الجديدة غير في نافذة جديدة)."
  }
}
Escrever-Ok 'FFmpeg completo'

# 2b. yt-dlp (opcional): reserva para links do Instagram e do YouTube que os baixadores simples não conseguem.
# Fica velho rápido (os sites mudam), então é atualizado a cada abertura: -U no executável, pip se veio pelo pip.
if (-not (Tem-Comando 'yt-dlp')) {
  Escrever-Aviso 'بثبّت yt-dlp (احتياطي لروابط إنستجرام ويوتيوب وX)...'
  if (Tem-Comando 'winget') {
    try { winget install -e --id yt-dlp.yt-dlp --accept-package-agreements --accept-source-agreements --silent | Out-Null; Atualizar-Path } catch { }
  }
  if (-not (Tem-Comando 'yt-dlp')) { try { Baixar-YtDlp-Portatil } catch { } }
} elseif (Tem-Comando 'yt-dlp') {
  # Pelo cmd: com ErrorActionPreference Stop, o PowerShell 5.1 trata a saída de erro redirecionada como erro e pararia aqui.
  cmd /c 'yt-dlp -U >nul 2>&1'
  if ($LASTEXITCODE -ne 0 -and (Tem-Comando 'python')) { cmd /c 'python -m pip install -q -U yt-dlp >nul 2>&1' }
}
if (Tem-Comando 'yt-dlp') { Escrever-Ok 'yt-dlp موجود' } else { Escrever-Aviso 'Sem o yt-dlp (opcional): links do Instagram e alguns do YouTube podem falhar.' }

# 3. Dependências do projeto
Escrever-Passo 'Instalando as dependências do bot'
$precisaInstalar = -not (Test-Path 'node_modules') -or
  ((Get-Item 'package-lock.json').LastWriteTime -gt (Get-Item 'node_modules').LastWriteTime)
if ($precisaInstalar) {
  npm ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Parar-Com-Erro 'تثبيت الحزم فشل. اتأكد من النت وشغّله تاني.' }
  (Get-Item 'node_modules').LastWriteTime = Get-Date
}
Escrever-Ok 'dependências prontas'

# 4. Configuração
Escrever-Passo 'Conferindo a configuração (.env)'
if (-not (Test-Path '.env')) {
  Copy-Item '.env.example' '.env'
  if (-not $SoPreparar) {
    $nome = Read-Host '   الاسم اللي هيظهر على الملصقات (Enter = "حوده حمودي💋")'
    if ($nome.Trim()) {
      $conteudo = (Get-Content '.env' -Raw -Encoding UTF8) -replace '(?m)^STICKER_PACK_NAME=.*$', "STICKER_PACK_NAME=$($nome.Trim())"
      [IO.File]::WriteAllText((Join-Path (Get-Location) '.env'), $conteudo, (New-Object System.Text.UTF8Encoding $false))
    }
  }
  Escrever-Ok '‏.env اتعمل (تقدر تغيّره بعدين من ملف .env في Notepad)'
} else {
  Escrever-Ok '‏.env موجود بالفعل'
}

if ($SoPreparar) { Escrever-Ok 'كله جاهز (وضع -SoPreparar: البوت ماشتغلش)'; exit 0 }

# 5. Ligar o bot
Escrever-Passo 'Ligando o bot'
if (-not (Test-Path 'sessao\creds.json')) {
  Write-Host '   أول مرة المتصفح هيفتح برمز QR.' -ForegroundColor White
  Write-Host '   على موبايل البوت: واتساب > الإعدادات > الأجهزة المرتبطة > ربط جهاز.' -ForegroundColor White
}
Write-Host '   عشان تقفل البوت، اقفل النافذة دي أو اضغط Ctrl + C.' -ForegroundColor White
$env:ABRIR_QR = 'true'
npm start --silent
if ($LASTEXITCODE -ne 0) { Read-Host "`nالبوت وقف بخطأ. اضغط Enter عشان تقفل" | Out-Null }
