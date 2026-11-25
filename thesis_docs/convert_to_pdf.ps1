# If updated copy exists and original is unlocked, overwrite original
$updatedAdmin = "C:\Users\albert\THESIS\thesis_docs\FishLedger_Questionnaire_1_ADMIN_STAFF_updated.docx"
$targetAdmin = "C:\Users\albert\THESIS\thesis_docs\FishLedger_Questionnaire_1_ADMIN_STAFF.docx"
if (Test-Path $updatedAdmin) {
    try {
        Move-Item -Path $updatedAdmin -Destination $targetAdmin -Force -ErrorAction Stop
        Write-Host "Successfully replaced $targetAdmin with updated version."
    } catch {
        Write-Host "Notice: $targetAdmin is currently open in Word. Converting $updatedAdmin to PDF directly."
    }
}

$adminToConvert = if (Test-Path $updatedAdmin) { $updatedAdmin } else { $targetAdmin }

$docs = @(
    $adminToConvert,
    "C:\Users\albert\THESIS\thesis_docs\FishLedger_Questionnaire_2_RETAILER.docx",
    "C:\Users\albert\THESIS\thesis_docs\FishLedger_Questionnaire_3_CONSUMER.docx",
    "C:\Users\albert\THESIS\thesis_docs\FishLedger_System_Evaluation_Questionnaire.docx"
)

$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
    foreach ($docPath in $docs) {
        $pdfPath = [System.IO.Path]::ChangeExtension($docPath, ".pdf")
        if ($pdfPath -like "*_updated.pdf") {
            $pdfPath = $pdfPath.Replace("_updated.pdf", ".pdf")
        }
        Write-Host "Converting $docPath to $pdfPath"
        $doc = $word.Documents.Open($docPath, $false, $true) # open read-only
        $doc.SaveAs([ref]$pdfPath, [ref]17)
        $doc.Close()
        Write-Host "Success: $pdfPath"
    }
} catch {
    Write-Error $_
} finally {
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
