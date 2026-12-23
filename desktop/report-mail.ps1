# Action Items "메일 작성": 내가 지난번 보낸 "... Action Item ..." 메일에 전체 회신 초안을 띄움. 보내지 않음 (Send 없음)
# 누구 PC든 동작: 받는 사람·참조·인사·머리말·제목 형식은 지난 메일 그대로, 날짜만 오늘로 바꾸고 보고 목록을 넣음
# 지난 메일이 없으면 새 메일 (제목 "Action Item - 12월 23일", 받는 사람 비움)
# PC 앱이 실행: powershell -File report-mail.ps1 -Html <보고 목록 조각.htm, UTF-8> -Date 2026-12-23
param([string]$Html, [string]$Date)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$dt = [datetime]::ParseExact($Date, 'yyyy-MM-dd', $null)
$Mon = $dt.Month; $Dy = $dt.Day   # 메일 변수 $m 과 겹치지 않게 (PowerShell은 대소문자 구분 안 함)
# 날짜 표기를 오늘로: "12월 18일" → "12월 23일", "12/18" · "12/20~25" → "12/23"
function Set-Today([string]$s) {
  $s = [regex]::Replace($s, '\d{1,2}\s*월\s*\d{1,2}\s*일', "${Mon}월 ${Dy}일")
  [regex]::Replace($s, '(?<![\d/])\d{1,2}/\d{1,2}(?:\s*~\s*\d{1,2}(?:/\d{1,2})?)?(?![\d/])', "$Mon/$Dy")
}

# 새로 연 작성 창 찾기
function Wait-Compose($ol, [scriptblock]$ok) {
  for ($n = 0; $n -lt 60; $n++) {
    Start-Sleep -Milliseconds 250
    $a = $ol.ActiveInspector()
    if ($a) { $c = $a.CurrentItem; if ($c.Class -eq 43 -and -not $c.Sent -and -not $c.EntryID -and (& $ok $c)) { return $c } }
  }
  throw '메일 작성 창을 찾지 못했습니다.'
}

# 내가 보낸 가장 최근 Action Item 메일: 보낸 편지함 + 받은 편지함 아래 폴더 전부 (규칙으로 옮겨 둔 경우)
function Find-LastReport($ns) {
  $me = $ns.CurrentUser.Name
  $best = $null
  $filter = "@SQL=""urn:schemas:httpmail:subject"" LIKE '%Action Item%'"
  $look = {
    param($f, [bool]$mine, [int]$depth)
    try {
      $r = $f.Items.Restrict($filter); $r.Sort('[SentOn]', $true)
      foreach ($m in $r) {
        if ($m.Class -ne 43) { continue }
        if (-not $mine -and $m.SenderName -ne $me) { continue }
        if (-not $script:best -or $m.SentOn -gt $script:best.SentOn) { $script:best = $m }
        break
      }
    } catch { }
    if ($depth -gt 0) { foreach ($s in $f.Folders) { & $look $s $mine ($depth - 1) } }
  }
  $script:best = $null
  & $look $ns.GetDefaultFolder(5) $true 0
  & $look $ns.GetDefaultFolder(6) $false 3
  $script:best
}

# 보고 목록을 서식 그대로 붙여넣기 (Outlook 편집기는 파일 삽입을 막음). 원래 클립보드는 되돌림
function Paste-Html($range, [string]$frag) {
  $pre = '<html><head><meta charset="utf-8"></head><body><!--StartFragment-->'; $post = '<!--EndFragment--></body></html>'
  $hdr = "Version:0.9`r`nStartHTML:{0:D10}`r`nEndHTML:{1:D10}`r`nStartFragment:{2:D10}`r`nEndFragment:{3:D10}`r`n"
  $enc = New-Object Text.UTF8Encoding($false)
  $sh = $enc.GetByteCount(($hdr -f 0, 0, 0, 0)); $sf = $sh + $enc.GetByteCount($pre); $ef = $sf + $enc.GetByteCount($frag); $eh = $ef + $enc.GetByteCount($post)
  $bytes = $enc.GetBytes(($hdr -f $sh, $eh, $sf, $ef) + $pre + $frag + $post)
  $prev = $null; try { $prev = [Windows.Forms.Clipboard]::GetDataObject() } catch { }
  $do = New-Object Windows.Forms.DataObject; $do.SetData('HTML Format', (New-Object IO.MemoryStream(, $bytes)))
  [Windows.Forms.Clipboard]::SetDataObject($do, $true)
  $range.Paste()
  if ($prev) { try { [Windows.Forms.Clipboard]::SetDataObject($prev, $true) } catch { } }
}

try {
  try { $ol = New-Object -ComObject Outlook.Application } catch { throw 'Outlook이 설치돼 있지 않거나 열 수 없습니다.' }
  $ns = $ol.GetNamespace('MAPI')
  $frag = [IO.File]::ReadAllText($Html, [Text.Encoding]::UTF8)
  $src = Find-LastReport $ns

  if ($src) {
    # 전체 회신은 화면 버튼으로 (코드의 ReplyAll()은 서명 배너가 깨짐)
    $topic = $src.ConversationTopic
    $src.Display(); $insp = $src.GetInspector; $insp.Activate(); Start-Sleep -Milliseconds 500
    $insp.CommandBars.ExecuteMso('ReplyAll')
    $m = Wait-Compose $ol { param($c) $c.ConversationTopic -eq $topic }
    try { $src.Close(1) } catch { }
    $sub = $src.Subject -replace '^(?i)(re|fw|fwd|회신|전달)\s*:\s*', ''
    $new = Set-Today $sub
    if ($new -eq $sub) { $new = "$sub - ${Mon}월 ${Dy}일" }
    $m.Subject = $new

    # 지난 메일의 인사·머리말(첫 "[날짜]" 줄 전까지)을 서식째 맨 위로 복사하고 날짜만 오늘로
    $d = $m.GetInspector.WordEditor
    $ps = $d.Paragraphs; $start = -1; $stop = -1
    for ($i = 1; $i -le [Math]::Min($ps.Count, 400); $i++) {
      $t = $ps.Item($i).Range.Text.Trim()
      if ($start -lt 0) { if ($t -match '(^|[\v\r\n])\s*(Subject|제목)\s*:') { $start = $ps.Item($i).Range.End } ; continue }   # 머리글이 한 문단(줄바꿈)일 수도 있음
      if ($t -match '^\[') { $stop = $ps.Item($i).Range.Start; break }
    }
    $len = 0
    if ($start -ge 0 -and $stop -gt $start -and ($stop - $start) -lt 2000) {
      $d.Range(0, 0).FormattedText = $d.Range($start, $stop).FormattedText
      $top = $d.Range(0, $stop - $start)   # 안의 글자가 바뀌면 끝 위치가 따라 움직임
      $dates = [regex]::Matches($top.Text, '\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![\d/])\d{1,2}/\d{1,2}(?:\s*~\s*\d{1,2}(?:/\d{1,2})?)?(?![\d/])') | ForEach-Object { $_.Value } | Select-Object -Unique
      foreach ($x in @($dates)) { $r = $top.Duplicate; $r.Find.Execute($x, $true, $false, $false, $false, $false, $true, 0, $false, (Set-Today $x), 2) | Out-Null }
      $len = $top.End
    }
    Paste-Html $d.Range($len, $len) $frag
  } else {
    $e = $ol.ActiveExplorer(); if (-not $e) { $ns.GetDefaultFolder(6).Display(); Start-Sleep -Seconds 2; $e = $ol.ActiveExplorer() }
    $e.Activate(); $e.CommandBars.ExecuteMso('NewMailMessage')
    $m = Wait-Compose $ol { param($c) -not $c.Subject -and -not $c.To }
    $m.Subject = "Action Item - ${Mon}월 ${Dy}일"
    $d = $m.GetInspector.WordEditor
    Paste-Html $d.Range(0, 0) $frag
  }

  # 서명 그림이 내 PC 링크면 받는 사람에게 깨짐 → 메일 안에 넣기
  foreach ($s in @($d.InlineShapes)) { try { if ($s.Type -eq 4 -and $s.LinkFormat.SourceFullName -notmatch '^https?:') { $s.LinkFormat.SavePictureWithDocument = $true; $s.LinkFormat.BreakLink() } } catch { } }
  $m.Save()
  $w = $m.GetInspector; $w.WindowState = 0; $w.Activate()
} catch {
  [System.Windows.Forms.MessageBox]::Show("메일 초안을 만들지 못했습니다.`n`n" + $_.Exception.Message, 'Action Items') | Out-Null
} finally {
  Remove-Item $Html -ErrorAction SilentlyContinue
}
