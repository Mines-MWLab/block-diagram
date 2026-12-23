@echo off
rem Opens the block diagram editor. Drop a .bdg file on this file to open it.
rem Uses base Anaconda Python, which has PyQt5.
start "" "C:\ProgramData\anaconda3\pythonw.exe" "%~dp0block_diagram.py" "%~1"
