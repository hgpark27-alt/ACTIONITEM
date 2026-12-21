# Action Items "메일 작성": 지난 "Rodrigo Action Item" 메일에 전체 회신 → 제목 날짜 바꾸고 맨 위에 보고 본문. 보내지 않음 (Send 없음)
# PC 앱이 실행: powershell -File report-mail.ps1 -Html <본문 조각.htm, UTF-8> -Day "12월 21일"
param([string]$Html, [string]$Day)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
try {
  $ol = New-Object -ComObject Outlook.Application
  $ns = $ol.GetNamespace('MAPI')

  # 지난 보고 메일: 받은 편지함 > 03 Action Item > Rodrigo, 없으면 보낸 편지함
  $src = $null
  $folders = @()
  try { $folders += $ns.GetDefaultFolder(6).Folders.Item('03 Action Item').Folders.Item('Rodrigo') } catch { }
  $folders += $ns.GetDefaultFolder(5)
  foreach ($f in $folders) {
    $it = $f.Items; $it.Sort('[ReceivedTime]', $true)
    foreach ($m in $it) { if ($m.Class -eq 43 -and $m.Subject -like 'Rodrigo Action Item*') { $src = $m; break } }
    if ($src) { break }
  }
  if (-not $src) { throw '지난 "Rodrigo Action Item" 메일을 찾지 못했습니다.' }

  # 전체 회신은 화면 버튼으로 (코드의 ReplyAll()은 서명 배너가 깨짐)
  $id = $src.EntryID; $topic = $src.ConversationTopic
  $src.Display(); $insp = $src.GetInspector; $insp.Activate(); Start-Sleep -Milliseconds 500
  $insp.CommandBars.ExecuteMso('ReplyAll')
  $m = $null
  for ($n = 0; $n -lt 40 -and -not $m; $n++) {
    Start-Sleep -Milliseconds 250
    $a = $ol.ActiveInspector()
    if ($a) { $c = $a.CurrentItem; if ($c.Class -eq 43 -and -not $c.Sent -and -not $c.EntryID -and $c.ConversationTopic -eq $topic) { $m = $c } }
  }
  if (-not $m) { throw '회신 창을 찾지 못했습니다.' }
  try { $src.Close(1) } catch { }

  $m.Subject = "Rodrigo Action Item - $Day"
  # 본문은 서식 그대로 붙여넣기 (Outlook 편집기는 파일 삽입을 막음). 원래 클립보드는 되돌림
  $frag = [IO.File]::ReadAllText($Html, [Text.Encoding]::UTF8)
  $pre = '<html><head><meta charset="utf-8"></head><body><!--StartFragment-->'; $post = '<!--EndFragment--></body></html>'
  $hdr = "Version:0.9`r`nStartHTML:{0:D10}`r`nEndHTML:{1:D10}`r`nStartFragment:{2:D10}`r`nEndFragment:{3:D10}`r`n"
  $enc = New-Object Text.UTF8Encoding($false)
  $sh = $enc.GetByteCount(($hdr -f 0, 0, 0, 0)); $sf = $sh + $enc.GetByteCount($pre); $ef = $sf + $enc.GetByteCount($frag); $eh = $ef + $enc.GetByteCount($post)
  $bytes = $enc.GetBytes(($hdr -f $sh, $eh, $sf, $ef) + $pre + $frag + $post)
  $prev = $null; try { $prev = [Windows.Forms.Clipboard]::GetDataObject() } catch { }
  $do = New-Object Windows.Forms.DataObject; $do.SetData('HTML Format', (New-Object IO.MemoryStream(, $bytes)))
  [Windows.Forms.Clipboard]::SetDataObject($do, $true)
  $d = $m.GetInspector.WordEditor
  $d.Range(0, 0).Paste()
  if ($prev) { try { [Windows.Forms.Clipboard]::SetDataObject($prev, $true) } catch { } }

  # 서명 배너가 내 PC 링크면 받는 사람에게 깨짐 → 메일 안에 넣기
  foreach ($s in @($d.InlineShapes)) { if ($s.Type -eq 4 -and $s.LinkFormat.SourceFullName -notmatch '^https?:') { $s.LinkFormat.SavePictureWithDocument = $true; $s.LinkFormat.BreakLink() } }
  $m.Save()
  $w = $m.GetInspector; $w.WindowState = 0; $w.Activate()
} catch {
  [System.Windows.Forms.MessageBox]::Show("메일 초안을 만들지 못했습니다.`n`n" + $_.Exception.Message, 'Action Items') | Out-Null
} finally {
  Remove-Item $Html -ErrorAction SilentlyContinue
}
