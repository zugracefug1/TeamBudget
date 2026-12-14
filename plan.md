# PLAN — 팀 예산관리 구현 계획 (v2: Claude 최대 자동화)

## 원칙
- 코드 붙여 넣기·배포·시험·GitHub 공개는 **Claude 가 명령줄 도구로 직접** 한다.
  - Apps Script: **clasp**(구글 공식 CLI)로 프로젝트 생성·코드 올리기(push)·배포(deploy)
  - API 시험: `curl`/node 로 웹앱에 직접 POST 해서 결과 확인
  - GitHub: **gh** CLI 로 저장소 생성·푸시·Pages 설정
- 사용자는 **구글·깃허브 로그인/권한 허용처럼 사람만 할 수 있는 일**만 한다. 전체 통틀어 아래 5가지뿐이다.

> 표시 규칙: 🤖 Claude 가 할 일 · 🙋 **내가 꼭 해야 하는 일** · ✅ 확인 방법
> 단계가 끝나면 Claude 가 status.md 를 갱신하고, 다음 단계 전에 결과를 보고·확인받는다.

## 🙋 사용자가 꼭 해야 하는 일 — 전체 요약
| # | 언제 | 할 일 | 소요 |
|---|---|---|---|
| ① | 0단계 | https://script.google.com/home/usersettings 에서 **Google Apps Script API 켜기** | 10초 |
| ② | 0단계 | Claude 가 띄운 구글 로그인 창에서 **계정 선택 → 허용** (clasp 로그인) | 30초 |
| ③ | 1단계 | Claude 가 준 링크로 Apps Script 편집기 열고 `setupSheets` **실행 → 권한 승인** (최초 1회) | 1분 |
| ④ | 3단계 | 로컬 화면을 **눈으로 한 번 보기** (디자인·사용감 확인) | 2분 |
| ⑤ | 9단계 | Claude 가 띄운 GitHub 로그인 창에서 **코드 입력 → 허용** (gh 로그인) | 30초 |

①②⑤는 처음 한 번만 하면 된다. ③은 구글 정책상 **"나로 실행"되는 웹앱의 권한은 본인이 편집기에서 직접 승인해야** 해서 자동화할 수 없다.

## 파일 구성 (최종)
```
TeamBudget/
├─ CLAUDE.md, prd.md, plan.md, status.md
├─ .gitignore              # .clasp.json 등 제외
├─ apps-script/            # clasp 로 구글에 올리는 폴더
│  ├─ Code.gs
│  ├─ appsscript.json      # 웹앱 설정: 실행=나, 액세스=모든 사용자(익명 포함)
│  (.clasp.json 은 프로젝트 루트에 생김, git 제외)
├─ tests/
│  └─ api-test.mjs         # 웹앱 API 자동 시험 스크립트(node)
├─ index.html, app.js, config.js   # 화면 (GitHub Pages: main 브랜치 루트)
   ├─ index.html
   ├─ app.js
   └─ config.js            # WEB_APP_URL 한 줄 (공개됨 — prd 7장)
```
- 로그인 토큰(`~/.clasprc.json`, gh 토큰)은 홈 폴더에만 있고 이 프로젝트 파일·커밋에는 절대 넣지 않는다.

---

## 0단계 준비 (도구 설치·로그인)
🤖 `npm install -g @google/clasp` 설치 → `clasp login` 실행(브라우저 창이 뜸).
🙋 ① Apps Script API 켜기 ② 뜬 창에서 로그인·허용.
✅ `clasp login --status` 가 로그인됨으로 나옴.

## 1단계 시트 초기화
🤖
1. `clasp create --type sheets --title "팀예산관리_가상데이터" --rootDir apps-script` → **스프레드시트 + 연결된 Apps Script 프로젝트를 자동 생성**.
2. `Code.gs`(`setupSheets()`, 공통 상수) · `appsscript.json`(시간대 Asia/Seoul, 웹앱 설정, 권한 범위 고정) 작성 → `clasp push`.
3. 편집기 링크·스프레드시트 링크를 채팅으로 전달.

🙋 ③ 편집기에서 함수 `setupSheets` 선택 → **실행** → 권한 승인 창에서 계정 선택 → 허용.
(이후 단계에서 권한 범위가 바뀌지 않게 appsscript.json 에 미리 고정해 두므로 다시 승인할 일 없음)

✅ Claude 가 2단계 API 로 시트 내용을 읽어 예산 12행·지출 30행·변경이력 0행 확인.

## 2단계 조회 API + 첫 배포
🤖
1. `doPost` 라우터, JSON 응답 헬퍼, `meta`·`list` 작성 → `clasp push`.
2. `clasp deploy` 로 **웹앱 첫 배포** → 배포 ID·웹앱 주소(…/exec)를 받아 `config.js` 에 기록, status.md 에 배포 ID 기록.
3. `tests/api-test.mjs` 로 웹앱에 POST(`text/plain`) → 목록·집행률 계산을 시트 원자료와 대조.

🙋 없음
✅ 시험 스크립트 통과(집행률 합계가 원자료 합계와 일치).

> 이후 코드 수정 시 Claude 는 항상 `clasp push` → `clasp deploy -i <배포ID>` 로 **같은 주소를 유지한 채 새 버전 배포**한다.

## 3단계 조회 화면
🤖 `docs/index.html`·`app.js`·`config.js` 작성(필터, 지출 목록, 집행률 표, 100% 초과 빨간색). `docs` 폴더에서 간이 웹서버를 띄우고 주소 전달.
🙋 ④ 브라우저로 열어 화면이 마음에 드는지 보고 의견 주기.
✅ 사용자 OK. (숫자 정확성은 Claude 가 2단계 시험으로 이미 확인)

## 4단계 등록
🤖 `create` + 서버 검증(양의 정수 금액, 등록된 부서·항목, 날짜, 필수값) + 예산 초과 경고 + LockService + 변경이력 → push·새 버전 배포. 화면 입력 폼·오류/경고 표시. 시험 스크립트에 추가: 정상 1건, 0·음수 금액, 미등록 부서, 예산 초과 건.
🙋 없음
✅ 정상 건 저장·이력 1행, 잘못된 건 거부, 초과 건 저장+경고 — 시험 통과.

## 5단계 수정
🤖 `update`(삭제 건 수정 금지, 이전값·새값 이력) → 배포. 화면 행 선택→폼 수정. 시험: 수정 후 값·수정일시·이력 확인, 삭제 건 수정 거부.
🙋 없음
✅ 시험 통과.

## 6단계 삭제
🤖 `delete`(상태만 `삭제`) → 배포. 화면 삭제 버튼+확인 창. 시험: 행 유지·상태 삭제·집행률 제외·이력 1행.
🙋 없음
✅ 시험 통과.

## 7단계 변경이력 확인 + 동시 저장 시험
🤖 `history` → 배포. 화면 이력 표. **동시 저장 시험**: 시험 스크립트로 등록 요청 10개를 동시에 보내 ID 중복·누락 없는지 확인. 시험으로 생긴 데이터는 결과 보고 후 `setupSheets` 재실행 필요 여부를 물어봄.
🙋 없음 (초기화하려면 편집기에서 `setupSheets` 다시 실행 — 선택)
✅ 4~6단계 작업이 이력에 모두 있고, 동시 등록 10건 ID 모두 다름.

## 8단계 Apps Script 최종 배포
🤖 코드 정리·주석 → push → 같은 배포 ID 로 최종 버전 배포. `clasp deployments` 로 쓰지 않는 배포 확인·정리. **로그인 안 된 요청**(쿠키 없는 curl)으로 전체 시험 다시 실행.
🙋 없음
✅ 전체 시험 통과, 웹앱 주소 2단계와 동일.

## 9단계 GitHub Pages 공개
🤖
1. 이 폴더에서 `git init`(상위 홈 폴더 저장소와 분리), `.gitignore`(`.clasp.json`, `node_modules` 등) 작성, 비밀값 없는지 검사 후 커밋.
2. `gh auth login --web` 실행(브라우저 창이 뜸).
3. 로그인되면 `gh repo create` 로 **공개 저장소 생성 + 푸시**, `gh api` 로 **Pages 켜기(main 브랜치 /docs)**.
4. 공개 주소가 뜰 때까지 기다렸다가 curl 로 페이지·API 동작 확인 → 주소 전달.

🙋 ⑤ 화면에 나온 코드를 GitHub 창에 입력 → 허용.
(공개 저장소 이름·생성은 이 단계 시작 때 한 번 더 확인받음)

✅ `https://<계정>.github.io/<저장소>/` 에서 조회·등록 동작, 저장소에 가상 데이터·공개 주소 외 비밀값 없음.

---

## 막힐 때 대체 경로
- 회사/학교 계정 정책으로 Apps Script API 켜기나 clasp 로그인이 안 되면 → 그 부분만 v1 방식(사용자가 편집기에 붙여 넣기·배포 버튼·주소 복사)으로 돌아간다.
- 계정 정책상 "모든 사용자(익명)" 액세스가 막혀 있으면 → 개인 구글 계정으로 다시 진행할지 물어본다.
- gh 로그인을 원하지 않으면 → 사용자가 GitHub 웹에서 저장소만 만들고, 푸시는 기존 git 자격증명으로 Claude 가, Pages 설정은 사용자가 한다.
