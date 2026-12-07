# Instalar Backpack no Windows: liga o servidor sozinho quando você entra no Windows e cria o atalho
# "Backpack" no Menu Iniciar e na Área de Trabalho. Não mexe nos seus dados (pasta data\).
# Atenção: a marca do app no fim usa os mesmos arquivos e a mesma ordem de lib/atualizar.js (ARQS_APP).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$ProgressPreference = 'SilentlyContinue'  # o PowerShell 5 baixa muito devagar com a barra de progresso ligada
# janelinha "Instalando..." para a pessoa ver que está andando (some sozinha no fim)
$script:tela = $null
function Passo($texto) {
  try {
    if (-not $script:tela) {
      $f = New-Object System.Windows.Forms.Form
      $f.Text = 'Backpack'; $f.Width = 440; $f.Height = 150; $f.StartPosition = 'CenterScreen'
      $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false; $f.TopMost = $true
      $ico = Join-Path $PSScriptRoot 'backpack.ico'
      if (Test-Path -LiteralPath $ico) { $f.Icon = New-Object System.Drawing.Icon $ico }
      $r = New-Object System.Windows.Forms.Label
      $r.Dock = 'Fill'; $r.TextAlign = 'MiddleCenter'; $r.Font = New-Object System.Drawing.Font('Segoe UI', 11)
      $f.Controls.Add($r); $f.Show(); $script:tela = @{ form = $f; rotulo = $r }
    }
    $script:tela.rotulo.Text = $texto
    [System.Windows.Forms.Application]::DoEvents()
  } catch { }
  Write-Output "passo: $texto"
}
function FecharTela() { if ($script:tela) { try { $script:tela.form.Close() } catch { }; $script:tela = $null } }
function Aviso($texto, $icone = 'Information') { FecharTela; [System.Windows.Forms.MessageBox]::Show($texto, 'Backpack', 'OK', $icone) | Out-Null }

# precisa de administrador para liberar as portas do celular no Firewall do Windows (uma vez só, aqui);
# sem isso, o toggle "Usar no celular" fica na mão de cada pessoa aceitar o aviso do Firewall na hora certa.
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  try {
    $argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argumentos
  } catch {
    Aviso "Para instalar (e liberar o celular na rede de casa), o Backpack precisa de permissão de administrador.`n`nAbra `"Instalar Backpack.cmd`" de novo e clique em Sim na janela do Windows." 'Warning'
  }
  exit
}

$app = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $app 'server.js'))) {
  Aviso 'Deixe a pasta "windows" dentro da pasta do Backpack (junto do server.js) e abra o instalador de novo.' 'Warning'; exit 1
}

# ---------- lugar fixo: a pessoa pode rodar de Downloads, da Área de Trabalho, de um pendrive... ----------
# O Backpack se copia sozinho para %LOCALAPPDATA%\Programs\Backpack (onde ficam os apps do usuário no
# Windows) e continua a instalação de lá. Quem já usa o Backpack em outra pasta (tem data\db.json) fica onde está.
$fixo = Join-Path $env:LOCALAPPDATA 'Programs\Backpack'
$jaUsado = Test-Path -LiteralPath (Join-Path $app 'data\db.json')
if (-not $jaUsado -and ($app.TrimEnd('\') -ne $fixo.TrimEnd('\'))) {
  Passo 'Copiando o Backpack para o computador...'
  New-Item -ItemType Directory -Force -Path $fixo | Out-Null
  # copia só os arquivos do app; data\ (se já existir lá, de uma instalação anterior) nunca é tocada
  & robocopy.exe $app $fixo /E /XD (Join-Path $app 'data') (Join-Path $app '.git') /XF '*.zip' /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8 -or -not (Test-Path -LiteralPath (Join-Path $fixo 'windows\instalar.ps1'))) {
    Aviso "Não consegui copiar o Backpack para $fixo.`n`nFeche outros programas e abra `"Instalar Backpack.cmd`" de novo." 'Error'; exit 1
  }
  FecharTela
  Start-Process -FilePath 'powershell.exe' -Wait -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $fixo 'windows\instalar.ps1')`""
  exit
}
$logs = Join-Path $app 'data\logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
Start-Transcript -LiteralPath (Join-Path $logs 'instalacao.log') -Force | Out-Null
try {
  Passo 'Instalando o Backpack...'
  Write-Output "== Instalar Backpack · $(Get-Date) · Windows $([Environment]::OSVersion.Version) · $env:PROCESSOR_ARCHITECTURE"
  Write-Output "pasta: $app"

  # arquivos baixados pelo navegador vêm marcados como "da internet"; desmarca para o Windows não bloquear os scripts
  Get-ChildItem -LiteralPath $app -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notlike '*\data\*' -and $_.FullName -notlike '*\.git\*' } | Unblock-File -ErrorAction SilentlyContinue

  # ---------- Node.js ----------
  $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    foreach ($c in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
      if (Test-Path -LiteralPath $c) { $node = $c; break }
    }
  }
  Write-Output "node: $node"
  # sem Node: instala sozinho a versão LTS oficial (nodejs.org), conferindo o SHA-256 publicado por eles
  if (-not $node) {
    Passo "Instalando o Node.js (só na primeira vez).`nIsso leva de 1 a 3 minutos, não feche..."
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      $arq = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
      $lts = (Invoke-RestMethod -UseBasicParsing -TimeoutSec 30 'https://nodejs.org/dist/index.json' | Where-Object { $_.lts } | Select-Object -First 1).version
      $nome = "node-$lts-$arq.msi"
      $msi = Join-Path $env:TEMP $nome
      Write-Output "baixando $nome"
      Invoke-WebRequest -UseBasicParsing -TimeoutSec 600 "https://nodejs.org/dist/$lts/$nome" -OutFile $msi
      $somas = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 "https://nodejs.org/dist/$lts/SHASUMS256.txt").Content
      $esperado = ($somas -split "`n" | Where-Object { $_ -match "\s$([regex]::Escape($nome))\s*$" } | Select-Object -First 1) -replace '\s.*$', ''
      $obtido = (Get-FileHash -LiteralPath $msi -Algorithm SHA256).Hash
      if (-not $esperado -or $obtido -ne $esperado.ToUpper()) { throw "SHA-256 do Node não bate ($obtido / $esperado)" }
      $p = Start-Process msiexec.exe -Wait -PassThru -ArgumentList "/i `"$msi`" /qn /norestart"
      Write-Output "msiexec saiu com $($p.ExitCode)"
      Remove-Item -LiteralPath $msi -Force -ErrorAction SilentlyContinue
    } catch { Write-Output "Node automático falhou: $($_.Exception.Message)" }
    foreach ($c in @("$env:ProgramFiles\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
      if (-not $node -and (Test-Path -LiteralPath $c)) { $node = $c }
    }
    Write-Output "node depois de instalar: $node"
  }
  if (-not $node) {
    Aviso "Não consegui instalar o Node.js sozinho (sem internet?).`n`nVou abrir o site nodejs.org: baixe o botão LTS, instale (Avançar até o fim) e abra `"Instalar Backpack.cmd`" de novo." 'Error'
    Start-Process 'https://nodejs.org'; exit 1
  }
  Write-Output "versão do node: $(& $node --version)"
  # o servidor.cmd usa este caminho se o "node" ainda não estiver no PATH (Node instalado agora, sem reiniciar)
  [IO.File]::WriteAllText((Join-Path $app 'data\node.txt'), $node)

  # ---------- Firewall: libera as portas do celular na rede Privada, sem depender do aviso na hora ----------
  # (desligado por padrão: só abre de verdade quando a pessoa ligar "Usar no celular" nas Configurações)
  try {
    Get-NetFirewallRule -DisplayName 'Backpack (celular)' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
    New-NetFirewallRule -DisplayName 'Backpack (celular)' -Description 'Backpack: QR Code e código de 6 números do "Usar no celular".' `
      -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4323, 4324 -Program $node -Profile Private | Out-Null
    Write-Output 'firewall: portas 4323 e 4324 liberadas na rede Privada'
  } catch {
    Write-Output "firewall: não consegui liberar as portas ($($_.Exception.Message)); o Windows pode perguntar na hora de ligar o celular"
  }

  # ---------- para o Backpack que estiver rodando desta pasta ----------
  $alvo = (Join-Path $PSScriptRoot 'servidor.cmd').ToLower()
  Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($alvo) } | ForEach-Object {
    $loop = $_.ProcessId
    Write-Output "parando servidor antigo (cmd $loop)"
    Stop-Process -Id $loop -Force -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "ParentProcessId=$loop" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  Start-Sleep -Seconds 2
  $ocupada = Get-NetTCPConnection -LocalPort 4322 -State Listen -ErrorAction SilentlyContinue
  if ($ocupada) {
    Write-Output "porta 4322 ocupada pelo processo $($ocupada[0].OwningProcess)"
    Aviso "Já tem outro Backpack aberto (porta 4322 ocupada).`n`nFeche a janela dele (ou reinicie o Windows) e abra este instalador de novo." 'Warning'
    exit 1
  }
  $log = Join-Path $logs 'server.log'
  if (Test-Path -LiteralPath $log) { Move-Item -LiteralPath $log -Destination "$log.1" -Force }

  Passo 'Ligando o Backpack...'
  # ---------- 1. servidor ligado sozinho ao entrar no Windows ----------
  $sh = New-Object -ComObject WScript.Shell
  $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
  $ico = Join-Path $PSScriptRoot 'backpack.ico'
  function Atalho($arquivo, $script, $descricao) {
    $l = $sh.CreateShortcut($arquivo)
    $l.TargetPath = $wscript
    $l.Arguments = '"' + (Join-Path $PSScriptRoot $script) + '"'
    $l.WorkingDirectory = $app
    $l.IconLocation = "$ico,0"
    $l.Description = $descricao
    $l.Save()
    Write-Output "atalho: $arquivo"
  }
  Atalho (Join-Path ([Environment]::GetFolderPath('Startup')) 'Backpack (servidor).lnk') 'servidor.vbs' 'Liga o servidor do Backpack'
  Start-Process $wscript -ArgumentList ('"' + (Join-Path $PSScriptRoot 'servidor.vbs') + '"')

  # ---------- 2. atalho "Backpack" no Menu Iniciar e na Área de Trabalho ----------
  foreach ($d in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    Atalho (Join-Path $d 'Backpack.lnk') 'abrir.vbs' 'Backpack: inventário pessoal'
  }

  # ---------- 3. aparecer em "Aplicativos instalados" (Configurações > Apps) e poder desinstalar por lá ----------
  $chaveDesinstalar = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Backpack'
  New-Item -Path $chaveDesinstalar -Force | Out-Null
  $versaoApp = '1.0.0'
  try { $versaoApp = (Get-Content -LiteralPath (Join-Path $app 'versao.json') -Raw | ConvertFrom-Json).versao } catch { }
  $tamanhoKB = 0
  try {
    $soma = (Get-ChildItem -LiteralPath $app -Recurse -File -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -notlike '*\data\*' } | Measure-Object -Property Length -Sum).Sum
    $tamanhoKB = [math]::Round($soma / 1KB)
  } catch { }
  New-ItemProperty -Path $chaveDesinstalar -Name 'DisplayName' -PropertyType String -Value 'Backpack' -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'DisplayVersion' -PropertyType String -Value $versaoApp -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'Publisher' -PropertyType String -Value 'Backpack' -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'DisplayIcon' -PropertyType String -Value "$ico,0" -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'InstallLocation' -PropertyType String -Value $app -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'UninstallString' -PropertyType String -Value ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'desinstalar.ps1') + '"') -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'NoModify' -PropertyType DWord -Value 1 -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'NoRepair' -PropertyType DWord -Value 1 -Force | Out-Null
  New-ItemProperty -Path $chaveDesinstalar -Name 'EstimatedSize' -PropertyType DWord -Value $tamanhoKB -Force | Out-Null
  Write-Output "registrado em Aplicativos instalados (v$versaoApp, $tamanhoKB KB)"

  # marca da versão do app instalada: se uma atualização mudar estes arquivos, o Backpack pede para reinstalar
  $bytes = New-Object System.Collections.Generic.List[byte]
  foreach ($a in @('instalar.ps1', 'servidor.cmd', 'servidor.vbs', 'abrir.vbs')) { $bytes.AddRange([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $a))) }
  $sha = [Security.Cryptography.SHA256]::Create()
  $marca = ([BitConverter]::ToString($sha.ComputeHash($bytes.ToArray())) -replace '-', '').ToLower()
  [IO.File]::WriteAllText((Join-Path $app 'data\app-instalado.txt'), $marca)
  Write-Output "marca do app: $marca"

  # espera o servidor responder
  $ok = $false
  for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    Start-Sleep -Milliseconds 700
    try { $ok = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:4322/api/ping').StatusCode -eq 200 } catch { }
  }
  Write-Output "servidor respondeu: $ok"
  if (-not $ok) {
    Aviso "Os atalhos foram criados, mas o servidor não respondeu.`n`nOs detalhes estão em data\logs\server.log e data\logs\instalacao.log." 'Warning'
    exit 1
  }
  Start-Process $wscript -ArgumentList ('"' + (Join-Path $PSScriptRoot 'abrir.vbs') + '"')
  $dica = if ($app.TrimEnd('\') -eq $fixo.TrimEnd('\')) { "A pasta que você baixou já pode ser apagada: o Backpack ficou instalado no computador." } else { "Se mover ou renomear a pasta do Backpack, abra este instalador de novo." }
  Aviso "Backpack instalado!`n`nO atalho está no Menu Iniciar e na Área de Trabalho. Para fixar na barra de tarefas: botão direito no Backpack do Menu Iniciar → Fixar na barra de tarefas.`n`n$dica"
  Write-Output '== fim: tudo certo'
} catch {
  Write-Output "ERRO: $($_.Exception.Message)"
  Aviso "Algo deu errado na instalação.`n`nOs detalhes estão em data\logs\instalacao.log." 'Error'
  exit 1
} finally {
  FecharTela
  Stop-Transcript | Out-Null
}
