# Local development changes

- 확장 업데이트 뒤 사이트별 다크모드, 영상 다크모드, 음량, Base64 링크가 저장은 켜짐인데 적용되지 않던 문제 수정. 켠 사이트 중 접근 권한이 남은 곳만 다시 등록, 열려 있던 탭은 새로고침 뒤 적용. 팝업의 다크모드와 Base64 켜짐 표시는 실제 등록 기준.
- Gmail 새 메일 알림 추가. 팝업 Gmail 탭에서 켜기, 기본 꺼짐. 새 필수 권한 `alarms` (경고 없음), 새 선택 권한 `notifications` 와 `mail.google.com` (켤 때만 요청). 제출 전 할 일: 콘솔의 권한 사유와 데이터 사용 항목, 공개 개인정보 안내, 스토어 설명에 Gmail 항목 추가.
- 안내 주소를 `lab.mascari4615.com` 에서 `toys.mascari4615.com` 으로. 제출 전 할 일: 콘솔의 홈페이지와 개인정보처리방침 주소를 `store-listing/metadata.json` 의 값으로.

Not a store submission or a release approval. Keep the manifest version during local iteration.
Identify trial builds by Git commit and package SHA256. Choose a version once for an approved release bundle.
At release preparation, collect the approved changes into the selected version's certification notes and empty this list.
