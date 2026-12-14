# STATUS — 팀 예산관리 진행 현황

마지막 갱신: 2026-12-14

## 현재 상태
- 1~9단계 완료, 10단계 로그인 구현·배포(@9). 로그인 없는 요청 거부 시험 9/9.
- 사용자 계정 입력 완료, 시험 계정으로 전체 시험 95/95 통과(시험 데이터 자동 정리). 열람 권한은 1차 시험에서 test 가 열람일 때 쓰기 거부 확인.
- 시트에 API 이력 없이 직접 수정된 값(생산팀 교육비 예산 115,000,000 / E-0002 / E-0008) — 사용자 답 없어 그대로 둠.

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
| 7 | 변경이력 + 동시 저장 시험 | 완료 | 2026-12-14 | 없음 |
| 8 | Apps Script 최종 배포 | 완료 | 2026-12-14 | 없음 |
| 9 | GitHub Pages 공개 | 완료 | 2026-12-14 | 웹에서 저장소 생성·Pages 설정 (gh 로그인 실패로 대체 경로) |

| 10 | 로그인(계정 시트) | 완료 | 2026-12-14 | 계정 입력 ✔ |

상태 값: 대기 / 진행중 / 사용자 확인 대기 / 완료

## 확인이 필요한 결정
- [x] 예산 초과 시 "저장하고 경고" (기본값으로 진행)
- [x] 가상 부서·항목 이름: 생산팀/품질팀/관리팀, 소모품비/교육비/출장비/회의비
- [x] 9단계 공개 저장소 이름: TeamBudget (사용자 '9단계까지 빠르게' 지시)

## 기록할 값 (비밀 아님)
- 스프레드시트 주소: https://drive.google.com/open?id=1RQ_hZxIToY83srl2-rbQiqcgwyXjv_8OoNRL4xBwjt4
- Apps Script 편집기: https://script.google.com/d/1p8H0O1ABMMrSBP05tiwhi511Vok4yzp6kqORPlER_yr5k1dMXnDUQ31Z/edit
- Apps Script 배포 ID: AKfycbzvECsp4sLXKSh3EYOVHGT9_ZIUczhle22sENv6eh1BzYeI98t5k66-IZ9GEcsgXpK06A (현재 @9)
- 웹앱 주소: https://script.google.com/macros/s/AKfycbzvECsp4sLXKSh3EYOVHGT9_ZIUczhle22sENv6eh1BzYeI98t5k66-IZ9GEcsgXpK06A/exec (루트 config.js 에도 기록)
- GitHub 저장소: https://github.com/zugracefug1/TeamBudget
- GitHub Pages 주소: https://zugracefug1.github.io/TeamBudget/ (Pages 소스: main /(root))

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
- 2026-12-14: 7단계 — history API(최신순·limit·id 필터, JSON 풀어서 반환), 화면 변경이력 표(변경 필드 diff, ID 클릭 필터). 동시 10건 시험에서 2건 잠금 대기(10초) 초과 → LOCK_WAIT_MS 30초로 올려 10/10 성공. 시험 79/79.
- 2026-12-14: 8단계 — @8 '8단계 최종' 배포, 배포 목록 @HEAD+@8 만 남음 확인, [자동시험] 37건 소프트 삭제로 정리.
- 2026-12-14: 9단계 — README 작성, TeamBudget 폴더 git init(main)·첫 커밋(.clasp.json 제외, 비밀값 검사 통과). gh auth login --web 2회 미완료.
- 2026-12-14: 9단계 — 사용자가 웹에서 저장소 생성, git push(main). Pages 소스가 /(root) 로 설정돼 README 가 보여 루트 index.html(→docs/) 추가·푸시. 공개 주소에서 실데이터 표시 확인. 정리 누락된 수식주입 시험 5건 추가 소프트 삭제 → 정상 30건.
- 2026-12-14: 사용자 요청으로 docs/index.html·app.js·config.js 를 저장소 루트로 이동(이동용 index.html 대체), docs/ 폴더 제거. 문서·시험 경로 수정.
- 2026-12-14: 루트 이동 후 사용자 브라우저가 예전 루트(→docs/)를 캐시(max-age=600)해 404 → docs/index.html 을 루트(?v=2)로 이동하는 페이지로 복구. 헤드리스로 docs/→루트 화면 데이터 표시 확인.
- 2026-12-14: 10단계(추가 요청) — 계정 시트·login/logout·토큰(CacheService 6h)·권한 수정/열람·5회 실패 10분 잠금·비밀번호 솔트+SHA-256×300 해시(첫 로그인 때 변환)·작성자 자동·변경이력 작업자 열. 화면 로그인 창/로그아웃/열람 전용. 시험 스크립트: 환경변수 계정, 만든 데이터 자동 정리. @9 배포, 계정 없이 가능한 시험 9/9.
- 2026-12-14: 10단계 시험 — test 계정 처음엔 권한=열람이라 쓰기 거부 확인(데이터 생성 없음), 사용자가 수정으로 변경 후 전체 95/95 통과, 동시 10건 10/10.
