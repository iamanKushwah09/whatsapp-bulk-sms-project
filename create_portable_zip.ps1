$sourceDir = 'E:\Whatsapp Bulk Sms Project\whatsapp-cloud-api-standalone'
$tempStage = 'E:\Whatsapp Bulk Sms Project\temp_portable_stage\whatsapp-cloud-api-standalone'
$zipPath = 'E:\Whatsapp Bulk Sms Project\whatsapp-cloud-api-standalone-portable.zip'

if (Test-Path 'E:\Whatsapp Bulk Sms Project\temp_portable_stage') {
    cmd /c "rmdir /s /q `"E:\Whatsapp Bulk Sms Project\temp_portable_stage`""
}
if (Test-Path $zipPath) {
    Remove-Item -Path $zipPath -Force
}

New-Item -ItemType Directory -Path $tempStage -Force | Out-Null

# Copy root files
Get-ChildItem -Path $sourceDir -File | Copy-Item -Destination $tempStage

# Copy backend WITH node_modules
robocopy "$sourceDir\backend" "$tempStage\backend" /E /XF *.log | Out-Null

# Copy frontend (exclude node_modules and android)
robocopy "$sourceDir\frontend" "$tempStage\frontend" /E /XD node_modules android /XF *.log | Out-Null

# Copy runtime
if (Test-Path "$sourceDir\runtime") {
    robocopy "$sourceDir\runtime" "$tempStage\runtime" /E | Out-Null
}

Write-Host "Compressing Portable Standalone ZIP..."
Compress-Archive -Path "E:\Whatsapp Bulk Sms Project\temp_portable_stage\whatsapp-cloud-api-standalone" -DestinationPath $zipPath -CompressionLevel Optimal

# Cleanup temp
cmd /c "rmdir /s /q `"E:\Whatsapp Bulk Sms Project\temp_portable_stage`""

Write-Host "Portable ZIP Created Successfully!"
Get-Item $zipPath | Select-Object Name, Length, LastWriteTime

