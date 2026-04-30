# Oracle PL/SQL 로컬 분석기 — 상세 구현 계획서

> 작성일: 2026-04-29  
> 목적: 100% 로컬(오프라인) 환경에서 Oracle PL/SQL 코드를 분석·시각화·해석하는 웹 애플리케이션

---

## 🎯 프로젝트 목표

- 인터넷 연결 **전혀 없이** 동작하는 순수 로컬 웹 앱
- 회사 내부망·폐쇄망 환경에서 코드가 외부로 유출되지 않음
- 빌드 결과물(`dist/`) 만 복사하면 어디서든 브라우저로 실행 가능

---

## ✅ 확정된 기술 스택

| 영역             | 기술                              | 이유                                    |
|------------------|-----------------------------------|-----------------------------------------|
| Framework        | Vite + React (SWC)                | 빠른 번들링, 경량 오프라인 앱 최적      |
| Styling          | Vanilla CSS                       | 외부 CDN 불필요, 완전한 커스텀 제어     |
| 코드 에디터      | **CodeMirror 6**                  | Monaco 대비 ~80% 용량 절감, 충분한 기능 |
| 구문 강조        | `@codemirror/lang-sql`            | PL/SQL 키워드 커스텀 확장 적용          |
| 파싱 엔진        | 자체 JS 파서 (Regex + State Machine) | 외부 의존성 없는 경량 PL/SQL 분석기  |
| 시각화           | D3.js (필요 모듈만 선택적 임포트) | 의존성 그래프, 흐름도 렌더링            |
| 내보내기         | **jsPDF + html2canvas**           | PDF 및 HTML 저장 모두 지원              |
| 보고서 언어      | **한국어 고정**                   | 다국어 처리 불필요                      |
| 폰트             | `@fontsource/inter`               | CDN 없이 폰트 내장                      |
| 아이콘           | Lucide React                      | 번들 포함, 오프라인 완전 지원           |

> ⚠️ 외부 CDN (Google Fonts, jsDelivr, unpkg 등) 및 외부 API 호출 전면 금지.
> 모든 자산은 npm으로 설치하고 Vite가 번들링합니다.

---

## ✅ 확정된 기능 결정사항

| # | 항목         | 결정 내용                                       |
|---|--------------|------------------------------------------------|
| 1 | 에디터       | CodeMirror 6 (경량, Monaco 대비 ~80% 용량 절감) |
| 2 | 보고서 언어  | 한국어 고정                                     |
| 3 | 내보내기     | PDF + HTML 모두 지원                            |
| 4 | 패키지 지원  | PACKAGE / PACKAGE BODY 모두 파싱 대상 포함      |

---

## 📦 예상 번들 크기

| 라이브러리          | 역할             | gzip 압축 후  |
|---------------------|------------------|---------------|
| React + React DOM   | UI 프레임워크    | ~45 KB        |
| CodeMirror 6 + SQL  | 코드 에디터      | ~100 KB       |
| D3.js (선택 모듈)   | 의존성 그래프    | ~90 KB        |
| jsPDF + html2canvas | PDF/HTML 저장    | ~150 KB       |
| Lucide React        | 아이콘           | ~20 KB        |
| Inter 폰트 (내장)   | 타이포그래피     | ~200 KB       |
| 자체 엔진 + 컴포넌트 | 핵심 분석 로직  | ~50 KB        |
| **합계**            |                  | **≈ 650 KB (gzip) / dist 폴더 약 2~2.5 MB** |

---

## 🖥️ 앱 화면 레이아웃

```
┌────────────────────────────────────────────────────────────┐
│  🔷 PL/SQL Analyzer          [파일열기] [샘플] [내보내기]   │  ← Header
├──────────────────────┬─────────────────────────────────────┤
│                      │  📊 분석 결과 패널                   │
│  📝 코드 에디터       │  ┌──────────┬──────────┬──────────┐ │
│  (CodeMirror 6)      │  │ 구조요약  │ 의존성맵 │ 흐름도  │ │  ← Tabs
│                      │  ├──────────┴──────────┴──────────┤ │
│                      │  │  해석 리포트 탭                  │ │
│                      │  └─────────────────────────────────┘ │
│                      │                                      │
├──────────────────────┴─────────────────────────────────────┤
│  [분석 실행 버튼]            상태 표시                       │  ← Footer
└────────────────────────────────────────────────────────────┘
```

---

## ⚙️ 분석 엔진 3단계 설계

### Phase 1 — Lexer (어휘 분석기)
PL/SQL 소스 코드를 토큰(Token) 단위로 분리

```
토큰 종류:
  KEYWORD     → CREATE, PROCEDURE, FUNCTION, TRIGGER, PACKAGE, PACKAGE BODY,
                 BEGIN, END, DECLARE, EXCEPTION, IS, AS, RETURN, ...
  IDENTIFIER  → 사용자 정의 이름 (프로시저명, 변수명, 테이블명)
  LITERAL     → 문자열('...'), 숫자
  OPERATOR    → :=, =, <>, >=, <=, ||, ..
  DML         → SELECT, INSERT, UPDATE, DELETE, MERGE
  COMMENT     → -- 한 줄 주석, /* */ 블록 주석
  PUNCTUATION → (, ), ;, .
```

### Phase 2 — Parser (구문 분석기)
토큰 배열 → AST(추상 구문 트리) 생성

추출 대상:

| 항목           | 설명                                              |
|----------------|---------------------------------------------------|
| 오브젝트 목록  | PROCEDURE / FUNCTION / TRIGGER / PACKAGE / CURSOR 이름 및 위치 |
| 변수 선언      | 이름, 데이터 타입, 기본값, CONSTANT 여부          |
| 파라미터       | IN / OUT / IN OUT, 타입                           |
| DML 작업       | SELECT/INSERT/UPDATE/DELETE 대상 테이블명          |
| 제어 흐름      | IF-ELSIF-ELSE, CASE, LOOP, WHILE, FOR, CURSOR LOOP |
| 예외 처리      | EXCEPTION WHEN 절의 예외 종류                     |
| 호출 관계      | 다른 프로시저/함수 호출 (pkg.proc() 형식 포함)    |

### Phase 3 — Analyzer (의미 분석기)
AST → Rule-based 한국어 해석 및 Code Smell 탐지

```
패턴 규칙 (예시):
  [R001] CURSOR + FOR LOOP     → "커서를 이용한 행 반복 처리"
  [R002] BULK COLLECT + FORALL → "대량 데이터 일괄 처리 (성능 최적화 패턴)"
  [R003] EXCEPTION WHEN OTHERS → "일반 예외 처리 블록 (주의: 예외 정보 손실 가능)"
  [R004] SELECT ... INTO       → "단일 행 조회 후 변수에 저장"
  [R005] MERGE INTO            → "UPSERT 패턴 (INSERT 또는 UPDATE)"
  [R006] PRAGMA AUTONOMOUS_TX  → "독립 트랜잭션 (주로 로깅 목적)"

Code Smell 탐지:
  [S001] SELECT * 사용        → 경고: 명시적 컬럼 지정 권장
  [S002] WHEN OTHERS THEN NULL → 위험: 예외 무시 패턴
  [S003] CURSOR 단순 루프     → 권장: BULK COLLECT + FORALL 사용 검토
  [S004] 하드코딩 리터럴      → 권장: 상수(CONSTANT) 또는 바인드 변수 사용
```

---

## 📁 프로젝트 파일 구조

```
Oracle_SQL_analyzer/
├── index.html
├── package.json
├── vite.config.js
├── src/
│   ├── main.jsx
│   ├── App.jsx
│   ├── index.css                       ← 전역 디자인 시스템 (CSS 커스텀 프로퍼티)
│   │
│   ├── components/
│   │   ├── Header/
│   │   │   └── Header.jsx
│   │   ├── Editor/
│   │   │   └── CodeEditor.jsx          ← CodeMirror 6 래퍼
│   │   ├── ResultPanel/
│   │   │   ├── ResultPanel.jsx         ← 탭 컨테이너
│   │   │   ├── StructureTab.jsx        ← 구조 요약
│   │   │   ├── DependencyTab.jsx       ← 의존성 맵 + D3 그래프
│   │   │   ├── FlowTab.jsx             ← 제어 흐름 트리
│   │   │   └── ReportTab.jsx           ← 한국어 해석 리포트
│   │   └── shared/
│   │       ├── Badge.jsx
│   │       ├── Card.jsx
│   │       └── DataTable.jsx
│   │
│   ├── engine/                         ← 분석 엔진 (순수 JS, 외부 의존성 없음)
│   │   ├── index.js                    ← 엔진 진입점 (analyze(code) → result)
│   │   ├── lexer.js                    ← 토큰 분리기
│   │   ├── parser.js                   ← 구문 분석기 (→ AST)
│   │   ├── analyzer.js                 ← 의미 분석 + 규칙 엔진
│   │   ├── flowBuilder.js              ← 제어 흐름 트리 생성
│   │   └── rules/
│   │       ├── patterns.js             ← 패턴 정의 (R001~)
│   │       └── smells.js               ← Code Smell 탐지 규칙
│   │
│   ├── hooks/
│   │   └── useAnalyzer.js              ← 분석 실행 React Hook
│   │
│   ├── utils/
│   │   ├── exportPdf.js                ← jsPDF + html2canvas PDF 내보내기
│   │   ├── exportHtml.js               ← HTML 내보내기
│   │   └── sampleCode.js              ← 내장 샘플 PL/SQL 코드
│   │
│   └── __tests__/                      ← 테스트 하네스 (Vitest)
│       ├── lexer.test.js
│       ├── parser.test.js
│       ├── analyzer.test.js
│       └── engine.integration.test.js
│
├── public/
└── README.md
```

---

## 🔢 단계별 개발 순서 (하네스 엔지니어링)

| 단계 | 작업                               | 결과물                         | 검증 방법             |
|------|------------------------------------|--------------------------------|-----------------------|
| 0    | 프로젝트 초기화 + 의존성 설치      | 실행 가능한 빈 앱              | `npm run dev` 확인   |
| 1    | 디자인 시스템 (CSS 토큰)           | 완성된 스타일 시스템           | 시각 확인            |
| 2    | Lexer 테스트 하네스 작성           | `lexer.test.js`                | 테스트 작성          |
| 3    | Lexer 구현                         | `lexer.js`                     | `npm test` 통과      |
| 4    | Parser 테스트 하네스 작성          | `parser.test.js`               | 테스트 작성          |
| 5    | Parser 구현                        | `parser.js`                    | `npm test` 통과      |
| 6    | Analyzer + Rules 테스트 하네스     | `analyzer.test.js`             | 테스트 작성          |
| 7    | Analyzer + Rules 구현              | `analyzer.js`, `rules/`        | `npm test` 통과      |
| 8    | 통합 테스트                        | `engine.integration.test.js`   | `npm test` 전체 통과 |
| 9    | 레이아웃 + 에디터 UI               | Header, CodeEditor             | 시각 확인            |
| 10   | Structure Tab                      | `StructureTab.jsx`             | 시각 확인            |
| 11   | Dependency Tab + D3 그래프         | `DependencyTab.jsx`            | 시각 확인            |
| 12   | Flow Tab                           | `FlowTab.jsx`                  | 시각 확인            |
| 13   | Report Tab (한국어 해석)           | `ReportTab.jsx`                | 시각 확인            |
| 14   | 파일 열기 + 샘플 코드              | `sampleCode.js`                | 기능 확인            |
| 15   | PDF + HTML 내보내기                | `exportPdf.js`, `exportHtml.js`| 파일 생성 확인       |
| 16   | 오프라인 검증 + 최종 폴리싱        | 최종 결과물                    | 네트워크 차단 테스트 |

---

## 🛠️ 개발 환경 설정 (Linux)

```bash
# 의존성 설치 명령어
npm install

# 개발 서버 실행
npm run dev

# 테스트 실행
npm test

# 프로덕션 빌드 (dist/ 폴더 생성)
npm run build
```

### package.json 주요 의존성

```json
{
  "dependencies": {
    "react": "^18.x",
    "react-dom": "^18.x",
    "@codemirror/view": "^6.x",
    "@codemirror/state": "^6.x",
    "@codemirror/lang-sql": "^6.x",
    "@codemirror/theme-one-dark": "^6.x",
    "d3-selection": "^3.x",
    "d3-force": "^3.x",
    "d3-zoom": "^3.x",
    "jspdf": "^2.x",
    "html2canvas": "^1.x",
    "lucide-react": "^0.x",
    "@fontsource/inter": "^5.x"
  },
  "devDependencies": {
    "@vitejs/plugin-react-swc": "^3.x",
    "vite": "^5.x",
    "vitest": "^1.x",
    "@testing-library/react": "^14.x",
    "@testing-library/jest-dom": "^6.x"
  }
}
```

---

## 📋 탭별 기능 명세

### 1. 구조 요약 탭 (Structure)
- 오브젝트 개요 카드: 타입 / 이름 / 라인수
- 파라미터 테이블: 이름 / 방향(IN/OUT) / 타입
- 변수 선언 테이블: 이름 / 타입 / 기본값 / CONSTANT 여부
- 예외 처리 목록: 처리된 예외 종류 및 위치
- 코드 복잡도 지표: Cyclomatic Complexity 수치

### 2. 의존성 맵 탭 (Dependencies)
- 테이블 접근 매트릭스:

  | 오브젝트 | 테이블명 | SELECT | INSERT | UPDATE | DELETE |
  |---------|---------|--------|--------|--------|--------|
  | proc_a  | emp     | ✅     |        | ✅     |        |
  | proc_a  | dept    | ✅     |        |        |        |

- D3.js 방향 그래프: 프로시저 → 테이블 관계 시각화

### 3. 흐름도 탭 (Control Flow)
- BEGIN/END 블록의 계층 구조 트리 시각화
- IF / LOOP / EXCEPTION 블록 색상 구분
- 블록 클릭 시 에디터 해당 라인으로 이동

### 4. 해석 리포트 탭 (Report)
- Rule-based 엔진 생성 한국어 자연어 설명
- 발견된 주요 패턴 목록 및 설명
- Code Smell 탐지 결과 목록 (심각도: 위험/경고/권장)
- PDF 및 HTML 내보내기 버튼