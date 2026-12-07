@echo off
rem Backpack - instalador para Windows 10 e 11 (dois cliques). O trabalho fica em windows\instalar.ps1.
rem Aberto de dentro do .zip, o Windows tira so este arquivo: explica como extrair, sem termos tecnicos.
if exist "%~dp0windows\instalar.ps1" goto instalar
powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show([string]::Concat([char]0x00C9, ' preciso extrair o Backpack antes de instalar:', [char]10, [char]10, '1. Feche esta janela.', [char]10, '2. Clique com o bot', [char]0x00E3, 'o direito no arquivo .zip do Backpack.', [char]10, '3. Escolha Extrair Tudo e depois Extrair.', [char]10, '4. Na pasta que abrir, d', [char]0x00EA, ' dois cliques em Instalar Backpack.'), 'Backpack')"
exit /b 1
:instalar
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\instalar.ps1"
