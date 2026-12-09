@echo off
rem بيثبّت الناقص ويشغّل البوت. دوس دبل كليك على الملف ده.
title ملصقات بالصوت لواتساب
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar.ps1"
if errorlevel 1 pause
