# STATUS — 팀 예산관리 진행 현황

마지막 갱신: 2026-12-14

## 현재 상태
- 1~6단계 완료. 웹앱 @5 배포(버전 4는 사용자 편집기 배포분이라 건너뜀), API 자동 시험 61/61 통과.
- 사용자 배포 @4 는 보관(삭제) 완료 → 남은 배포: @HEAD(개발용) + 우리 배포 1개.
- 시트에 [자동시험] 데이터가 쌓이는 중 (7단계 후 setupSheets 재실행으로 초기화할지 결정).
- 화면 수정·삭제 버튼 동작은 헤드리스 클릭 시험을 못 해 사용자 사용 중 확인 필요.
- **다음: 7단계 변경이력 + 동시 저장 시험 — 시작 전 확인받기.**

## 단계별 현황
| 단계 | 내용 | 상태 | 완료일 | 🙋 사용자 몫 |
|---|---|---|---|---|
| 0 | 준비(clasp 설치·로그인) | 완료 | 2026-12-14 | ① ✔ ② ✔ |
| 1 | 시트 초기화 setupSheets | 완료 | 2026-12-14 | ③ ✔ |
| 2 | 조회 API + 첫 배포 | 완료 | 2026-12-14 | 없음 |
| 3 | 조회 화면 | 완료 | 2026-12-14 | ④ ✔ |
| 4 | 등록 | 완료 | 2026-12-14 | 없음 |
| 5 | 수정 | 완료 | 2026-12-14 | 없음 |
| 6 | 삭제 | 완료 | 2026-12-14 | 없음 |
| 7 | 변경이력 + 동시 저장 시험 | 대기 | | 없음 |
| 8 | Apps Script 최종 배포 | 대기 | | 없음 |
| 9 | GitHub Pages 공개 | 대기 | | ⑤ GitHub 로그인 허용 |

상태 값: 대기 / 진행중 / 사용자 확인 대기 / 완료

## 확인이 필요한 결정
- [x] 예산 초과 시 "저장하고 경고" (기본값으로 진행)
- [x] 가상 부서·항목 이름: 생산팀/품질팀/관리팀, 소모품비/교육비/출장비/회의비
- [ ] 9단계 공개 저장소 이름 (예: TeamBudget)

## 기록할 값 (비밀 아님)
- 스프레드시트 주소: https://drive.google.com/open?id=1RQ_hZxIToY83srl2-rbQiqcgwyXjv_8OoNRL4xBwjt4
- Apps Script 편집기: https://script.google.com/d/1p8H0O1ABMMrSBP05tiwhi511Vok4yzp6kqORPlER_yr5k1dMXnDUQ31Z/edit
- Apps Script 배포 ID: AKfycbzvECsp4sLXKSh3EYOVHGT9_ZIUczhle22sENv6eh1BzYeI98t5k66-IZ9GEcsgXpK06A (현재 @5)
- 웹앱 주소: https://script.google.com/macros/s/AKfycbzvECsp4sLXKSh3EYOVHGT9_ZIUczhle22sENv6eh1BzYeI98t5k66-IZ9GEcsgXpK06A/exec (docs/config.js 에도 기록)
- GitHub Pages 주소: (9단계 후)

## 작업 로그
- 2026-12-14: 요구사항 정리, prd·plan·status·CLAUDE.md 작성.
- 2026-12-14: plan v2 — clasp·gh 로 붙여 넣기·배포·시험·공개를 Claude 가 하도록 변경. 사용자 몫은 로그인·권한 승인 5가지로 줄임.
- 2026-12-14: 0단계 — clasp 3.4.1 전역 설치, `clasp login` 완료.
- 2026-12-14: 1단계 — `clasp create-script --type sheets` 로 시트+스크립트 생성, .clasp.json 은 프로젝트 루트(git 제외), Code.gs·appsscript.json(Asia/Seoul, scope=spreadsheets.currentonly, webapp 익명) push. 가상 지출 30건 중 관리팀 출장비 107.5%·회의비 95%.
- 2026-12-14: 1단계 확인 — 사용자 setupSheets 실행·승인. API 로 지출 30건(합계 21,270,000), 관리팀 출장비 107.5%·회의비 95% 확인. (변경이력 0행은 7단계 history API 로 재확인 예정)
- 2026-12-14: 2단계 — doPost 라우터·meta·list·오류 JSON 처리·testList 추가, push, `clasp create-deployment` 로 첫 배포(@1). tests/api-test.mjs 20/20 통과.
- 2026-12-14: 3단계 — 조회 화면(필터·KPI 4개·집행률 표(90%↑ 주황, 100%↑ 빨강)·지출 목록, 출력 시 HTML 이스케이프). 로컬 서버 8510, 헤드리스 크롬으로 실데이터 렌더링 확인.
- 2026-12-14: 3단계 사용자 확인 OK.
- 2026-12-14: 4단계 — create(검증: 날짜·등록 조합·양의 정수·100억 상한·작성자 필수·길이 제한, LockService tryLock 10초, ID=최대+1, 변경이력 기록, 연도별 예산 초과 warning, 수식 주입 방지 ' 접두). 화면 등록 폼+미리 검증+경고 표시. @2 배포, 시험 39/39. 변경이력 행 확인은 7단계 history API 로.
- 2026-12-14: 5단계 — update(삭제 건 거부, ID·상태 불변, 변경 없으면 unchanged 로 저장·이력 생략, 이전값/새값 이력, 예산 초과 warning), list 응답에서 내부 _row 제거. 화면 목록 '수정' 버튼→폼 채움·수정 모드·취소. @3 배포, 시험 52/52. 삭제 건 수정 거부 시험은 6단계에서.
- 2026-12-14: 열려 있던 편집기 탭의 1단계 코드가 구글 HEAD 를 덮어씀 → 사용자가 그 상태로 새 배포 @4 생성(API 없음). 우리 배포 @3 은 영향 없음. 로컬 최신 코드로 다시 push 해 HEAD 복구·일치 확인.
- 2026-12-14: 사용자 동의로 @4 배포 보관(clasp delete-deployment), 주소 404 확인.
- 2026-12-14: 6단계 — delete(상태·수정일시만 변경, 이미 삭제 거부, 이전/새값 이력). 화면 삭제 버튼+확인 창+목록 메시지, 수정 중인 건 삭제 시 수정 모드 해제. @5 배포, 시험 61/61(삭제 건 수정 거부·ID 재사용 없음 포함).
