@echo off
rem بيخلي البوت يفتح لوحده لما تدخل ويندوز. دبل كليك تاني يلغي.
title تشغيل البوت مع ويندوز
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\ligar-com-windows.ps1" %*
