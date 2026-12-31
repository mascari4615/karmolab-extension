# KarmoLab 확장 (Chrome, Edge MV3)

스토어 배포용 확장. 개발용 확장 (Mascari4615.github.io 의 `apps/karmo-web-extension`) 과 별개. 기존 유튜브 기능은 `storage` 와 `www.youtube.com` 사용. Base64 링크 찾기는 `activeTab`, `scripting`과 사용자가 켠 사이트의 선택 접근 권한 사용.
정본: `memo/projects/karmolab/apps/karmolab-extension.md`

## 기능

확장 아이콘 또는 유튜브 상단 **KarmoLab** 버튼에서 공통 팝업 열기. 유튜브, 아카라이브, 디시인사이드, 공통 키워드, 사이트 도구 탭. 한국어 자동 번역, 키워드 편집, 사용자 차단 켜기/끄기와 차단 목록 검색/해제. Escape 또는 바깥 클릭으로 닫기, 저장하지 않은 키워드 입력은 유지.

차단 직후 화면 왼쪽 아래 **되돌리기**로 취소. 최근 알림 최대 3개, 직접 닫기. 늦게 끝나는 채널 정보 조회가 취소한 차단을 다시 만들지 않음.

관리 패널의 **쇼츠**에서 날짜, 오늘 집계, 집계 표시 방식, 시청 시간 변경. 기존 팝업과 같은 설정 사용.

**유튜브 설정 백업과 복원**에서 저장된 설정 16개와 차단 목록을 JSON으로 다운로드. 복원 파일을 고르면 설정 수와 차단 수 미리보기, **이 설정과 목록 합쳐 복원**으로 적용. 기존 차단은 유지하고 설정은 백업 값으로 변경. 저장 전 키워드 입력은 보존. 시청 기록, 사이트 접근 권한, 음량과 Base64 사이트 설정은 제외. 파일 최대 1MiB, 형식과 값 검증, 저장 실패 시 적용 값을 이전 상태로 복구. 복구마저 실패하면 화면에 안내.

관리 패널의 **화면 밀도**에서 **댓글 모양**을 컴팩트로 선택하면 시간, 20px 프로필 사진과 본문을 같은 줄에 표시. 사진을 누르면 아이디와 채널 열기, 차단 메뉴. 본문 글자는 12~20px, 줄 높이는 18~32px 슬라이더로 조절, 큰 글자에서는 최소 4px 여유 보장. 마우스를 올리거나 키보드로 선택하면 반응 버튼 표시, 터치 환경에서는 항상 표시. 펼친 긴 댓글의 접기 버튼은 화면 아래에 붙고, 접은 뒤 댓글 시작으로 복귀.

홈 상단과 관리 패널의 **한 줄 영상 수**에서 2~6개를 라디오형 슬라이더로 선택. 클릭, 드래그와 방향키에 즉시 반영하고 저장. QHD에서도 같은 열 수를 유지하며 영상이 화면에 비례해 커집니다. 좁은 창에서는 카드 가독 폭에 맞춰 열 수만 축소, 선택값은 유지. **기본** 체크로 원래 유튜브 배치 복원. 홈 밖의 목록과 제목 글자, 썸네일 비율 유지. 예전 픽셀 폭 설정과 백업은 열 수로 변환. 홈 차단은 카드 더보기 옆 아이콘으로 표시, 별도 줄 없음.

홈 카드의 눈 가림 아이콘은 **홈 추천 숨김**. 해당 채널을 홈 일반 영상 목록에서만 숨기고, 누른 영상에서 유튜브의 **관심 없음 → 이유를 알려주세요 → 동영상이 마음에 들지 않습니다 → 제출**을 진행. 다른 영상에 의견을 반복 전송하지 않습니다. 검색과 댓글은 유지. 유튜브 UI가 바뀌거나 단계를 확인하지 못하면 홈 숨김만 유지하고 전송 실패/부분 진행을 안내. 관리 패널의 **홈 추천에서 숨긴 채널**에서 해제. 해제는 이미 유튜브에 보낸 의견을 되돌리지 않습니다. 홈 숨김 목록도 백업과 합쳐 복원에 포함.

컴팩트 댓글 날짜는 `1M`, `2W`, `3D`, `4h`, `5m`처럼 축약. 마우스를 올리면 원래 날짜, 수정 표시는 연필로 유지. 쇼츠 댓글창에서는 날짜와 사진의 여백을 줄이고 답글 수를 본문 아래로 배치하여 좁은 창의 본문 폭 확보. 일반 영상의 댓글과 쇼츠는 각 화면 폭에 맞춘 배치.


유튜브 댓글과 답글의 **한국어로 번역** 버튼 자동 클릭, 기본 켜짐. 동적으로 추가된 댓글도 처리. **원문 보기**를 누른 댓글은 유지하며 실패 시 반복 클릭 없음. 확장 팝업의 **유튜브 댓글 한국어 자동 번역**으로 새 번역 중지. 유튜브가 해당 버튼을 제공하는 댓글만 대상, 다른 언어 번역 버튼은 제외. 별도 번역 서버나 추가 권한 없음.

| 기능 | 파일 | 끄기 |
| --- | --- | --- |
| 쇼츠 올린 날짜 표시 | `features/shorts-date.js`, `.css` | 팝업 체크 (`chrome.storage.sync` 의 `shortsDate`) |
| 오늘 본 쇼츠의 영상 수와 재시청 포함 횟수 | `features/shorts-count.js`, 날짜 배지 아래 표시 | 팝업 집계 체크와 표시 설정 (`chrome.storage.local`) |
| 사용자 차단: 영상, 쇼츠, 댓글 숨김 | `features/user-block.js`, `.css` | 팝업 체크, 차단 목록의 해제 (`chrome.storage.local`) |
| Base64 웹 주소 링크화 | `features/base64-core.js`, `base64-links.js`, `.css`, `base64-background.mjs` | 팝업의 이 사이트에서 켜기/끄기 (`chrome.storage.local`) |
| 키워드 숨김 | `features/keyword-core.js`, `keyword-comments.js`, `user-block.js` | 댓글과 영상/Shorts 제목, 체크와 키워드 저장 |
| 사이트별 음량 기억과 300% 증폭 | `features/volume-*`, `background.mjs` | 팝업 음량 적용, 증폭 중지 |
| 사이트별 다크모드 | `features/dark-mode-*`, `features/vendor/` | 팝업 다크모드 켜기/끄기 |
| 밤 화면 (어둡게, 따뜻하게) | `features/night-*` | 팝업 사이트 도구의 밤 화면, 단축키 Alt+Shift+N |

## 사이트별 다크모드 (로컬 시험판)

일반 웹페이지에서 확장 아이콘 → **이 사이트 다크모드** → **다크모드 켜기**. 처음에는 해당 사이트 접근 허용 필요. 기본 꺼짐, 켠 사이트만 다음 방문과 새 탭에도 적용. 같은 프로토콜/호스트의 포트는 공유. **다크모드 끄기**로 같은 사이트의 열린 탭을 원래 색상으로 복원. 다른 기능과 공유하는 사이트 접근 권한은 유지하며, 브라우저 확장 설정에서 회수 가능.

KarmoLab 자체 엔진이 브라우저에서 계산한 실제 글자, 배경, 테두리 색상을 변환. 외부 CSS 다운로드와 추가 호스트 권한 없이 동작. 밝은 사진과 광고 칸 (iframe) 은 조금 어둡게, 큰 배경 그림 위에는 검은 층, 웹 컴포넌트 (섀도 DOM) 안까지 적용, 열 때 흰 화면 번쩍임 감소. 각 강도는 팝업 **세부 설정**에서 조절. 영상, canvas와 SVG는 원래 색상 유지. 글 목록과 동적 댓글, class/style 변경과 화면 크기 변경을 감지하며 끄면 확장 전용 속성과 스타일 제거. 원래 인라인 스타일과 폼 입력값은 변경하지 않음. 페이지 내용 수집/업로드, 원격 코드 실행과 추가 리소스 요청 없음.

## Gmail 새 메일 알림

팝업 **Gmail** → **메일 알림 켜기**. 기본 꺼짐, 켤 때 알림 권한과 `mail.google.com` 접근만 요청. 이 브라우저에 로그인된 Gmail 계정 (최대 5개) 의 안 읽은 받은편지함 목록 (`/mail/u/N/feed/atom`) 을 1분마다 읽고, 켠 뒤 새로 온 메일만 알림. 3통까지는 따로, 더 많으면 하나로 묶음. 알림을 누르면 그 메일 열기. 브라우저가 켜져 있을 때만 동작. 저장하는 것은 계정 주소, 메일 id 와 시각, 안 읽은 수. 제목, 보낸 사람, 본문은 저장하지 않음. 끄면 저장값과 알림 권한 회수. 코드 `features/gmail-*.mjs`, 시험 `test/gmail.test.mjs`.

## 밤 화면

팝업 **사이트 도구** → **밤 화면**. 화면 전체를 곱하기 층으로 어둡고 따뜻하게. 광고 iframe 과 전체 화면 영상까지 덮고 클릭은 그대로 통과. 기본은 켠 사이트만 (그 사이트 권한 요청), **모든 사이트에 적용**을 고를 때만 모든 사이트 권한 요청. 어둡게 0~80%, 따뜻하게 0~100%, 시간 예약 (자정 넘김 가능), 사이트별 빼기, 다크모드를 켠 사이트에서는 강도 비율 (기본 50%). 단축키 Alt+Shift+N 은 브라우저 확장 단축키 화면에서 변경. 브라우저 UI, 새 탭, 확장 스토어, PDF 뷰어는 덮지 못함.

영상 다크모드 세부 설정: **최대 밝기** (100% 미만이면 밝은 장면을 부드럽게 누름), **갑자기 밝아지는 장면 누르기** (적응 시간 0.2~4초), **크림색, 옅은 색 페이지도 어둡게**. 앞의 둘을 켜면 모든 프레임을 처리해 GPU 사용이 늘어 기본은 꺼짐.

iframe, 닫힌 Shadow DOM, 브라우저 설정/스토어, PDF 뷰어는 지원 범위 밖. 글자가 이미지에 그려진 버튼과 복잡한 배경 그림, 색상으로 의미를 구분하는 차트는 보정 한계. 이미 어두운 사이트에서 어색하면 끄기. 밝기 조절과 자동 감지는 이번 범위 밖.

새 기능은 `features/` 에 파일 한 쌍, 팝업에 체크 하나, `_locales` 문구.

`registerContentScripts` 로 만든 등록은 확장 업데이트 때 브라우저가 비움 (저장값과 사이트 권한은 유지). 다크모드, 영상 다크모드, 음량, Base64 는 서비스 워커가 뜰 때마다 `features/site-scripts.mjs` 의 `restoreScripts` 로 빠진 등록을 되살림. 밤 화면, 아카라이브, 디시인사이드는 각 배경 파일이 맞춤. 팝업의 다크모드, 영상 다크모드, Base64 켜짐 표시는 실제 등록까지 확인.

## 댓글 키워드와 사이트 음량 (0.4.0 로컬)

**키워드 숨김**에 한 줄당 단어 하나를 넣고 저장. 최대 200개, 각 200자. 댓글 본문과 영상/Shorts 제목에 포함된 단어를 대소문자 구분 없이 비교하며 정규식은 사용하지 않음. 일치하는 댓글은 안내 없이 숨기고, 부모 댓글은 답글도 함께 숨김. 팝업의 **유튜브 > 숨긴 항목**에서 **한 번 보기**로 복구. 검색, 홈, 구독과 추천 목록의 일치하는 제목 카드는 숨기고 빈자리 정리. 이름과 영상 설명은 비교 대상에서 제외. 기존 사용자 차단과 독립, 끄거나 단어를 지우면 복원.

댓글과 답글, 영상 제목, Shorts 제목은 각각 켜고 끄기. 기존 키워드 목록은 공유하며 전체 중지도 유지. 이전 설정은 세 범위 모두 켜진 상태로 이어짐.

차단한 사용자가 있으면 소유자를 아직 모르는 Shorts는 확인하는 동안 가림. 조회 실패도 가린 상태로 유지하며 **현재 페이지 숨김과 복구**에서 다시 확인 가능. 원문 제목/썸네일 없이 유형과 이유, 가린 항목 수 표시. 같은 영상의 중복 카드는 한 항목으로 집계.

**한 번 보기**는 다음 페이지로 이동하면 초기화. **예외 허용**은 해당 영상/채널/댓글을 이 브라우저에서 허용하며 **예외 해제**로 다시 차단. 안정된 댓글 ID가 없으면 한 번 보기만 제공. 원래 사용자 차단 목록과 키워드를 지우지 않음.

**이 사이트 음량**에서 0-300%를 고르고 **이 사이트에 적용**. 처음에는 해당 사이트 접근 권한, 100% 초과는 탭 소리 접근도 요청. 값은 프로토콜/호스트/포트별로 로컬 저장. 100% 이하의 HTML 영상/오디오는 다음 방문에도 자동 적용. 100% 초과는 브라우저 제한 때문에 새 탭에서 확장 아이콘을 열어 한 번 적용해야 함. 저장값은 유지하되 자동으로 소리 접근을 시작하지 않음.

증폭 중에는 탭 소리를 AudioContext로 바로 재생. 녹음, 마이크 접근, 서버 전송 없음. **증폭 중지**는 연결을 닫고 기본 재생으로 복귀하며 저장값 유지. 탭 종료도 연결 해제. 이미 큰 소리를 증폭하면 찌그러질 수 있음. 브라우저 설정/확장 스토어와 일부 보호된 재생은 지원하지 않음. 일반 모드에서는 WebAudio만 쓰는 앱과 다른 출처의 iframe까지 음량 복원을 보장하지 않음.

검증: `node scripts/verify-utilities.cjs`. 임시 Edge, 실제 탭 소리와 작은 시험 음원 사용. 200%/100% 출력 진폭 비교, 50% 새로고침 복원, 동적 오디오, 증폭 중지, 댓글 숨김과 **한 번 보기** 복구/변경/키보드, 아카라이브 색 팔레트의 색 바꾸기와 빼기, 터치 화면에서 팝업 모든 버튼 44px 시험. 확인 문구가 한국어라 리눅스에서는 `LANGUAGE=ko` 필요. 선택 권한 승인창은 사전 허용한 시험이라 별도 미검증.

## Base64 링크 찾기 (0.3.0)

일반 웹페이지에서 확장 팝업의 **이 사이트에서 켜기** → 브라우저가 요청하면 해당 사이트 접근 허용. 본문과 댓글의 Base64가 완전한 HTTP/HTTPS 주소면 목적지 도메인의 링크로 표시. 0.3.1부터 원문은 보존하되 기본으로 접고, 옆 화살표로 펼쳐 선택/복사 가능. 링크는 본문 글꼴과 색을 따르며 클릭할 때 새 탭으로 열기. 디코딩 서버, 원문 전송, 목적지 미리 요청 없음.

사이트별 기본값은 꺼짐. 켠 사이트는 다음 방문에도 동작하며 새 댓글도 처리. **이 사이트에서 끄기**로 원문 복원과 자동 실행 등록 해제, 추가 사이트 권한 회수. 기존 유튜브 기능이 쓰는 필수 접근은 유지. 사이트는 프로토콜과 호스트 단위이며 같은 호스트의 포트는 공유.

표준 Base64, URL-safe, 패딩 생략 지원. 스크립트 주소, 계정/암호 포함 URL, 제어문자, 잘못된 인코딩은 무시. 입력창, 편집 영역, 기존 링크와 코드 블록은 건드리지 않음. 브라우저 설정/확장 스토어, iframe/Shadow DOM, 줄바꿈으로 분리된 토큰은 지원 범위 밖.

브라우저 시험: `node scripts/verify-base64.cjs`. 임시 확장 설치의 로컬 fixture 호스트만 사전 허용하여 실제 팝업, 자동 등록, 주입, 동적 본문, 복원을 검증. 운영 manifest의 선택 권한 승인창과 사용자의 실제 설치본 적용은 별도 확인 대상.

홈/구독/검색 카드의 영상 정보 아래, 댓글의 좋아요/답글 줄 또는 영상/쇼츠의 구독 버튼 뒤 **차단** → 확인. 차단한 부모 댓글은 답글까지, 차단한 답글 작성자는 해당 답글만 숨김. 직접 연 차단 영상/쇼츠는 재생을 멈추고 안내 표시. 팝업의 **해제**로 복원. 유튜브 계정의 차단 설정과 별개이며, 목록은 이 브라우저에만 저장.

## 오늘 본 쇼츠 (0.4.0)

시청 시간도 함께 표시: `오늘 12개 / 18회 / 23분`. 1분 미만은 초, 1시간 이상은 시간/분. 팝업의 **시청 시간 함께 표시**로 시간만 숨겨도 기록 유지. 집계 체크를 끄면 영상 수, 횟수와 시간 수집 모두 중지.

시청 시간은 기능 적용 뒤부터 기록. 보이는 현재 쇼츠가 실제로 재생한 시간이며 2초 미만 시청과 같은 영상의 자동 반복도 포함. 2배속으로 10초 시청하면 실제 경과 10초로 집계. 일시 정지, 버퍼링, 광고, 차단, 숨긴 탭, 화면 밖 재생과 탐색 점프 제외. 여러 탭의 겹친 재생 구간은 한 번만 합산.

5초마다 저장하고 탭 숨김, 페이지 이탈, 집계 중지 때도 저장 시도. 브라우저 강제 종료 시 마지막 5초 안팎은 저장되지 않을 수 있음. 기존 영상 수/횟수에서 과거 시청 시간을 추정하지 않음. 같은 기기의 현지 자정 초기화, 로컬 저장만 사용. 시간만의 저장 실패도 기존 숫자로 감추지 않고 오류 표시.

날짜 아래 기본 표시 **오늘 12개 / 18회**. 영상 수는 같은 영상 하루 한 번, 횟수는 다른 쇼츠로 이동했다 돌아온 재시청 포함. 팝업에서 영상 수, 재시청 포함 횟수, 둘 다 중 선택. 표시 설정을 바꿔도 두 수치의 기록 유지.

활성 쇼츠 플레이어가 화면에 절반 이상 보이고 탭이 보이는 상태에서 실제로 2초 재생하면 집계. 일시 정지, 버퍼링, 광고, 차단 덮개, URL과 영상 DOM이 다른 전환 구간은 제외. 같은 화면의 자동 반복은 새로운 방문으로 세지 않음. 과거 유튜브 기록을 가져오지 않으며 기능을 켠 뒤부터 집계.

기기 현지 자정에 초기화, 이전 날짜의 영상 ID/방문 기록 삭제. 이 브라우저의 로컬 저장소만 사용하며 서버 전송 없음. 방문마다 별도 키로 저장해 여러 탭의 수 증가가 서로 덮어쓰지 않음. 집계 체크를 끄면 새 기록과 표시 중지, 오늘의 기존 기록 유지. 날짜 표시를 꺼도 집계 표시 독립 동작. 읽기/저장 실패는 배지에 표시.

검증: `node --test`, `node scripts/verify-shorts-count.cjs`. 브라우저 시험은 임시 프로필의 실제 확장, 재생되는 MediaStream 시험 영상, 홈/구독 레이아웃 fixture와 팝업 사용. `VERIFY_PUBLIC=1`은 공개 유튜브 채널의 카드도 검증. 로그인한 사용자의 홈/구독 실제 설치본은 별도 확인. `node scripts/preview-shorts-count.cjs`로 직접 조작할 미리보기.

표시 이름 대신 채널 핸들/ID로 구분. 공개 채널 페이지 조회 성공 시 둘을 연결. 작성자 링크가 없는 썸네일은 공개 영상 정보 조회, 동시 요청 최대 3개. 조회 실패, 미지원 레이아웃은 추측해서 숨기지 않음. 핸들 변경, 로그인 전용 콘텐츠, 라이브 채팅은 지원 보장 범위 밖.

브라우저 검증: Playwright 설치 후 `node scripts/verify-user-block.cjs` (Edge, 격리된 DOM 시험), `node scripts/verify-user-block-live.cjs` (번들 Chromium, 실제 확장과 공개 유튜브). `PLAYWRIGHT_MODULE`로 모듈 경로, `VERIFY_OUTPUT`으로 캡처 경로 지정 가능. `VERIFY_MUTATION=1`은 차단 판정 제거 후 검사 실패 확인용. 실제 시험은 임시 프로필만 사용.

## 로컬로 써 보기

1. `edge://extensions` 또는 `chrome://extensions` 에서 개발자 모드
2. 압축해제된 확장 로드 -> 이 폴더

### 개발 중 다시 읽기

로컬 수신기를 처음 추가한 설치본은 확장 관리의 다시 로드 1회 필요. 이전 코드에는 수신기가 없으므로 소스 변경이나 유튜브 새로고침만으로 활성화되지 않음. 그 뒤에는 에이전트가 설치 경로에서 실행:

```
node scripts/reload-local.mjs
```

기본 ID는 이 PC의 로컬 KarmoLab. 다른 설치는 `--id <확장 ID>`, 다른 소스 폴더는 `--root <설치 폴더>`. KarmoDevExtension의 갱신 명령과 별도. 실행할 때만 127.0.0.1:17379에서 최대 65초 대기, 알람으로 명령을 받은 KarmoLab이 자기 자신을 다시 읽고 열린 유튜브 페이지 새로고침. 다른 사이트는 필요할 때 페이지 새로고침. 새 창이나 새 탭 생성 없음.

완료 판정은 버전 번호가 아니라 새 실행 식별자, 현재 소스의 SHA256, 갱신 요청 응답 모두 일치. 응답 없음/포트 점유/새 코드 불일치는 실패. 명령 서버 없이 상시 로컬 서버 실행 불필요. 로컬 연결은 확장 ID와 전용 헤더 확인, 웹페이지 Origin 및 preflight 거부. 임의 코드나 페이지 조작 명령 미지원.

로컬 manifest의 개발용 background는 제품용 `background.mjs`로 교체하고, loopback 접근은 `pack.mjs`에서 제거 (`alarms` 는 Gmail 알림이 써서 유지). 스토어 ZIP에 개발 수신기 파일 제외. 제품용 음량 background와 offscreen 문서는 유지. `node scripts/verify-local-reload.cjs`는 임시 Edge 프로필에서 같은 버전의 코드 변경과 자기 재로드, 유튜브 재주입을 두 차례 검증. `VERIFY_BROWSER=chromium`은 추가 Chromium 시험용.

## 스토어 zip

```
node pack.mjs
```

`dist/karmolab-<버전>.zip`. 로컬 개발과 화면 수정마다 manifest 버전을 올리지 않음. 같은 개발 묶음에서는 번호 고정, 서로 다른 작업본은 Git 커밋과 ZIP SHA256으로 구분.

사용자 체험 뒤 배포를 맡긴 릴리스 묶음을 확정할 때 스토어에 제출한 버전과 비교해 다음 번호를 한 번 선택. 이미 정한 미제출 버전은 묶음 확정 시 그대로 사용할 수 있음. 버전 번호만으로 스토어 제출이나 공개를 판정하지 않음. CI는 같은 번호의 runtime 수정 허용, 번호를 바꿀 때의 역행은 차단.

## 업데이트 자동화

`node scripts/prepare-release.mjs`로 테스트, 문법 검사, zip 생성. `release-notes/<버전>.txt`에 심사 테스트 안내를 함께 작성.

main push는 검사와 ZIP 생성만 실행. 로컬 언팩판으로 사용자가 체험한 뒤 배포를 맡기면 workflow_dispatch의 submit으로 같은 ZIP을 Chrome과 Edge 양쪽에 제출. 워크플로는 양쪽 결과와 재개용 receipt를 별도 보관. 제출 접수와 심사 승인, 실제 공개는 다른 상태.

- Edge secrets: `EDGE_CLIENT_ID`, `EDGE_API_KEY`. 기존 등록 product ID는 workflow에 고정.
- Chrome secrets: `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`. variables: `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`.
- 수동 실행: workflow action `package`는 검사만, `submit`은 제출, `status`는 조회. 제출 대상 기본값 `both`.
- 재개: 이전 workflow run의 receipt를 `resume_run`으로 복원. 불명확한 POST 결과는 재전송 없이 먼저 상태 확인.
- Edge 작업 상태 조회의 HTTP 200/202 모두 처리. 저장된 작업 ID로 재개해 같은 ZIP 재업로드 방지.
- 새 등록, 메타데이터 변경, 최초 공개에 필요한 항목은 스토어 대시보드에서 설정. 키는 소스, zip, 로그에 담지 않음.

## 스토어 문구

최신 등록용 한, 영 설명과 짧은 설명 제안은 [store-listing](store-listing/README.md)에 관리합니다. 아래 초기 문구와 콘솔의 실제 저장 상태를 구분합니다.

- 이름: KarmoLab
- 짧은 설명 (ko): 유튜브 댓글 자동 번역, 컴팩트 댓글, 홈 영상 크기 조절, 채널 숨김과 쇼츠 통계를 한곳에서 관리하세요.
- 짧은 설명 (en): Customize YouTube comments and Home layout, translate comments into Korean, hide channels, and track Shorts viewing.
- 분류: 도구 (Tools)
- 권한 사유 (English, 스토어 입력용)
  - `alarms`: Runs the optional Gmail new mail check once a minute, only while the user has turned that feature on.
  - `notifications`: An optional permission requested only when the user turns on Gmail alerts. Shows a notification for new mail; clicking it opens the mail.
  - `mail.google.com`: Optional site access requested only when the user turns on Gmail alerts. Reads the unread inbox feed of accounts already signed in to the browser to detect new mail. Read only. Subjects, senders and message text are shown in the notification, are not stored, and are not sent to any server.
  - `storage`: Stores feature settings and the user's channel block list in browser extension storage.
  - `www.youtube.com`: Displays YouTube Shorts publication dates, retrieves public channel and video information, adds channel blocking controls, and hides content according to the user's settings.
  - `activeTab`: Used after an explicit user action in the extension popup to access the current tab for Base64 link detection and per-site volume controls.
  - `scripting`: Injects packaged Base64 link detection, volume control, dark mode, night screen and optional Arca.live scripts and styles into websites enabled by the user. Registers or unregisters content scripts to apply these features on subsequent visits to permitted sites. No remotely hosted code is executed.
  - `offscreen`: Maintains an offscreen document that uses Web Audio to play audio from a user-selected tab and adjust its volume up to 300%. It does not use the microphone or record, store, or upload audio.
  - `tabCapture`: An optional permission used only when the user explicitly applies a volume setting above 100% in the extension popup. Captures audio from that tab for amplified playback. It does not capture video or microphone audio, and it does not record, store, or upload audio.

Chrome 개발자 콘솔의 **개인 정보 보호 관행 → 권한 요청 이유**에서 위 사유를 각 권한의 입력란에 넣고 **임시저장**. README나 ZIP에 사유를 추가하는 것만으로 콘솔 값이 저장되지는 않음. 새 권한을 추가한 릴리스는 제출 전에 각 입력란 저장 여부 확인.
- 개인정보: 외부로 수집하는 사용자 데이터 없음. Gmail 알림을 켜면 메일 목록을 브라우저 안에서만 읽음. 날짜 조회 요청에 쿠키를 싣지 않는다 (`credentials: "omit"`)
- 원격 코드: 없음

### 상세 설명 (ko)

KarmoLab은 유튜브 댓글과 홈 화면을 내 취향에 맞게 조절하는 확장 프로그램입니다. 유튜브 상단의 KarmoLab 버튼에서 설정을 열고 변경 사항을 바로 확인하세요.

- 댓글 한국어 자동 번역: 유튜브가 제공하는 한국어 번역 버튼을 자동으로 누릅니다. 직접 원문 보기로 바꾼 댓글은 유지합니다.
- 컴팩트 댓글: 프로필 사진, 짧은 날짜, 수정 표시와 답글을 간결하게 배치합니다. 글자 크기와 줄 높이도 조절할 수 있습니다.
- 홈 한 줄 영상 수: 2~6개 중 선택하고 화면에 즉시 반영합니다. 기본 유튜브 배치로 복원할 수 있습니다.
- 키워드 필터와 채널 차단: 원치 않는 영상, 쇼츠와 댓글을 숨기고 차단 직후 되돌릴 수 있습니다.
- 홈 추천 숨김: 댓글과 검색 결과는 유지하면서 특정 채널을 홈에서만 숨깁니다. 숨김 버튼을 누른 영상에는 유튜브 관심 없음과 동영상이 마음에 들지 않습니다 의견 전송을 진행합니다. 유튜브 화면에 따라 의견 전송이 끝나지 않을 수 있으며, 로컬 숨김 해제는 이미 전송한 의견을 취소하지 않습니다.
- 쇼츠 정보: 게시 날짜, 오늘 본 영상 수, 재시청 포함 횟수와 시청 시간을 확인합니다.
- 설정 백업: 유튜브 설정, 차단 목록과 홈 숨김 목록을 JSON으로 내보내고 합쳐 복원합니다.
- 사이트 도구: 직접 켠 사이트에서 Base64 웹 주소를 링크로 표시하고, 음량을 최대 300%까지 조절합니다. 100%를 넘는 증폭은 사용자가 적용한 탭의 오디오 캡처를 사용합니다.

댓글 번역은 유튜브가 한국어 번역 버튼을 제공하는 댓글에 적용됩니다. 음량 증폭은 마이크와 영상을 캡처하지 않으며 오디오를 녹음, 저장하거나 업로드하지 않습니다.

### Detailed description (en)

KarmoLab lets you customize YouTube comments and your Home layout. Open settings with the KarmoLab button at the top of YouTube and see changes immediately.

- Automatic Korean comment translation: automatically activates YouTube's Korean translation button when available. Comments you switch back to the original remain unchanged.
- Compact comments: a concise layout for profile pictures, short relative dates, edited indicators, and replies, with adjustable text size and line height.
- Home layout: choose 2 to 6 videos per row with immediate updates, or restore YouTube's default layout.
- Keyword filters and channel blocking: hide unwanted videos, Shorts, and comments, with an undo action after blocking.
- Home-only channel hiding: hide a channel from Home while keeping its comments and search results. Clicking hide also attempts YouTube's Not interested and I don't like the video feedback flow for that video. Feedback may remain incomplete if YouTube's interface changes. Removing a local hide does not undo feedback already sent to YouTube.
- Shorts information: view publication dates, today's unique videos, viewing visits including repeat visits, and viewing time.
- Settings backup: export YouTube settings, blocked channels, and Home-hidden channels as JSON and merge them when restoring.
- Site tools: turn on Base64 web address links for individual sites and adjust volume up to 300%. Amplification above 100% uses audio capture from the tab where you explicitly apply it.

Comment translation requires YouTube to provide a Korean translation button. Volume amplification does not capture video or microphone audio, and audio is not recorded, stored, or uploaded.

## 개인정보

확장 아이콘에서 공통 팝업을 엽니다. 유튜브 상단 KarmoLab과 아카라이브 설정 버튼도 같은 팝업을 엽니다. 팝업 직접 열기를 지원하지 않는 브라우저에서는 오른쪽 위 확장 아이콘에서 열 수 있습니다. 공통 키워드의 미저장 초안은 브라우저 세션 동안 복구합니다.

**디시인사이드** 탭에서 갤러리 URL이나 ID를 입력해 차단하거나 해제할 수 있습니다. **공통 키워드** 탭에서 세 사이트가 공유하는 키워드와 키워드별 작성자 자동 차단을 설정합니다.

- 차단과 설정 데이터는 브라우저에 저장하며 외부 수집 서버로 보내지 않음
- Gmail 알림은 직접 켰을 때만 기존 Gmail 로그인으로 안 읽은 메일 목록 조회. 계정 주소, 메일 id 와 시각만 기기에 저장, 메일 내용은 저장하거나 보내지 않음
- 아카라이브는 팝업에서 선택 접근을 허용한 뒤 켜기. 차단, 팔로우 글 모아보기, 읽음과 스크랩 표시, 인사이트 지원
- 아카라이브의 공개 프로필과 글, 로그인된 스크랩 목록 조회에는 기존 사이트 세션 사용. 로그인 정보와 글 본문을 외부 서버로 보내지 않음
- 아카라이브 목록, 설정과 기록은 KarmoLab에서 관리. 기존 Dev 이전 기능은 종료, 저장된 데이터는 유지
- 기능을 켜거나 끈 뒤 이미 열린 아카라이브 탭은 새로고침 필요. 켜기와 끄기는 저장 목록을 변경하지 않음
- 아카라이브 목록과 설정은 해당 관리 화면에서 별도 JSON 백업. 유튜브 백업과 별개
- 날짜 조회는 유튜브의 공개 영상 정보에서, 쿠키 없이 (`credentials: "omit"`)
- 쇼츠 날짜는 `chrome.storage.sync`에 저장. 차단 목록 동기화가 꺼져 있으면 목록을 기기에 저장.
- 공통 키워드 동기화를 켠 기기에서는 키워드와 키워드별 자동 차단 여부를 브라우저의 `chrome.storage.sync`로 공유. 같은 브라우저 계정과 확장 ID 필요. 처음 켤 때 저장된 목록을 병합.
- **작성자와 갤러리 차단 목록도 동기화**를 더 켜면 YouTube, 아카라이브, 디시인사이드 작성자 차단과 디시 갤러리 차단을 공유. 차단 추가와 해제를 양쪽 기기에 반영. 자동 차단 예외도 공유.
- 공개 채널/영상 정보 조회에 쿠키 제외. 차단 목록을 외부 서버에 보내지 않음
- 확장 삭제 시 로컬 차단 목록 삭제
