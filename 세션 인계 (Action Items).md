# Action Items 앱 - 세션 인계 (2026-12-18)

> 이 세션은 Action Items 앱 전담이다. 처음 만든 세션(2026-11-03~12-08, 이전 계정)은 계정 이주로 이어서 열 수 없어서, 아래 맥락으로 새로 시작한다.

## 1. 무엇인가
- 업무 메모 → 할 일(타겟 날짜) → 완료, 팀장 보고용 일일 업무보고 텍스트를 한 번에 복사하는 앱. 사용자 혼자 쓰고, 회사 PC와 폰에서 같은 데이터를 본다.
- 요구사항 원본: `REQUIREMENTS.md`(2026-11-03, 사용자 답 포함). 사용법: `설치\README.txt`.

## 2. 구조
| 부분 | 위치 | 비고 |
|---|---|---|
| 웹앱(본체) | `C:\Users\ParkHG\NEW\` `index.html` `app.js` `core.js` `style.css` | 화면·로직. 순수 함수는 `core.js`, 테스트 `tests\core.test.js` (`npm test` = `node --test`) |
| 데이터·동기화 | Firebase Realtime DB (`firebase-config.js`, `database.rules.json`) | 로그인 없이 "이름 = 열쇠". 같은 이름이면 PC·폰 실시간 동기화 |
| 배포 | GitHub `hgpark27-alt/ACTIONITEM`, `main`에 push → Actions `pages.yml`(npm test 후 Pages 배포) | 주소 `https://hgpark27-alt.github.io/ACTIONITEM/` |
| PC 앱 | `desktop\ActionItem.cs` → `desktop\build.ps1` → `desktop\dist\ActionItem.exe` | .NET Framework 4 + WebView2로 위 주소를 띄우는 창. 항상 위, Ctrl+Alt+Space, 자동 실행. 설치 불필요 exe 1개 |
| 설치본 | `%LOCALAPPDATA%\Programs\ActionItem\ActionItem.exe` (11/04 11:01) | 바탕화면 `Action Items.lnk`, 시작 메뉴, 레지스트리 Run `ActionItem`(자동 실행) |
| 테스트 실행 | 바탕화면 `Action Items (테스트).lnk` = `desktop\dist\ActionItem.exe "C:\Users\ParkHG\NEW"` | 폴더 인자를 주면 로컬 파일로 띄우고 설치하지 않음 |
| 배포용 묶음 | `설치\ActionItem.exe`, `ActionItem.zip`, `README.txt` | 메일로 보낼 땐 zip |

- 웹앱을 고치면 push만 하면 PC 앱·폰 모두 바뀐다(PC 앱은 주소를 띄우는 껍데기). exe를 다시 빌드할 일은 창 동작(C#)을 바꿀 때뿐.

## 3. 지금 상태 (2026-12-18 확인)
- 커밋 20개, 마지막 `8a8f815` 2026-12-08 "화면 가득일 때 오른쪽 아래 확대 버튼".
- **커밋 안 된 변경 2개**: `desktop\ActionItem.cs`(+65줄: exe 하나가 설치 파일 역할 - 내 계정 폴더에 복사, 바로가기, 자동 실행 경로 갱신, 테스트 모드면 설치 안 함), `.gitignore`(+1줄 `설치/`). 11/04 11:01 빌드한 dist·설치본 exe에는 이미 들어가 있는 코드로 보임(추정). 커밋할지 사용자에게 물어볼 것.
- 주요 기능 흐름(커밋 기록): 빠른 입력·날짜별 정리·완료 → Memo→Action 끌어다 놓기, 이름 로그인, 분류 색, 빨강 변경 표시(12시간 뒤 자동 해제), Ctrl+Z → Note(서랍) → 설정(CSV·다크모드·자동 실행) → 주간업무(이번 달 월~금 달력, 반복 매주·격주·매월 n째·마지막, 7일 안 업무는 액션 아이템에 ↻로 자동) → 검은 점(보고서 복사 제외) → LV·MN·NY 시각 → 확대 버튼.

## 4. 일할 때 지킬 것
- 사용자는 개발자가 아니다. 넓게 말하면 의도를 읽고 방법은 직접 정한다. 전역 지침(`~/.claude/CLAUDE.md`)과 메모리를 따른다.
- 화면: 메모리 `design-style`, 브랜드 `app-brand-rodrigo`(새로 만드는 앱 대상. 이 앱은 이미 만든 앱이라 시킬 때만 로고 작업).
- 동작이 바뀌는 변경은 `core.js`에 실패하는 테스트부터. push 전 `npm test`.
- 고치기 전 원본을 같은 폴더 `구버전\`에 복사(전역 지침). git이 있어도 사용자 규칙이다.
- push(배포)는 사용자에게 실제 반영되는 일이니 확인 후 한다.
- 세션은 `C:\Users\ParkHG`에서 연다(`/cd` 금지). 작업 폴더는 `C:\Users\ParkHG\NEW`.

## 5. 외부 브리지 (2026-12-18 추가, 잡일 세션)
- `bridge\ai.mjs`: Claude Code·Duet가 Firebase REST로 직접 항목을 넣고(add) 보고(list) 완료(done)한다. 이름 RDRG의 열쇠 `ncbf624e089596c7ef3e670d1`. core.js의 parseQuickInput·nameToKey를 그대로 쓰므로 **core.js의 이 두 함수나 항목 필드(category, title, done, date, memo, order, changed, createdAt, updatedAt)를 바꾸면 브리지도 같이 고쳐야 한다.**
- 브리지가 넣는 항목에는 앱이 모르는 필드 `by: "claude"`, `srcThread`(메일 스레드 제목), `srcKey`(Outlook EntryID), `note`가 붙는다. 앱 화면에 출처를 보여 주고 싶으면 이 필드를 쓰면 된다.
- 사용처: `KORTEK\메일 비서`(Duet가 저녁 8시·아침 6시에 메일을 골라 Action Items에 넣을지 묻는 흐름). README 참고.

## 관련
- 런처: 바탕화면 `클로드코드 런처`에서 이 세션 이름 "Action Items 앱"으로 연다.
