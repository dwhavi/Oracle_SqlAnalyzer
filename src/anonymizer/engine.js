/**
 * PL/SQL 익명화 엔진
 * 실명 식별자 → 가명(Greek 접두어)으로 치환하고 매핑을 저장/복원
 */

import { tokenize, TokenType, significantTokens } from '../engine/lexer.js';

// ── 그리스 알파벳 목록 ─────────────────────────────────
const GREEK = [
  'ALPHA','BETA','GAMMA','DELTA','EPSILON','ZETA','ETA','THETA',
  'IOTA','KAPPA','LAMBDA','MU','NU','XI','OMICRON','PI',
  'RHO','SIGMA','TAU','UPSILON','PHI','CHI','PSI','OMEGA',
];

/** 카테고리별 접두어 */
const PREFIXES = {
  TABLE:     'TBL',
  PROCEDURE: 'PRO',
  FUNCTION:  'FUN',
  TRIGGER:   'TRG',
  PACKAGE:   'PKG',
  SEQUENCE:  'SEQ',
  CURSOR:    'CUR',
  TYPE:      'TYP',
  COLUMN:    'COL',
  VARIABLE:  'VAR',
};

/** 카운터로 가명 생성: TBL_ALPHA, TBL_BETA, ... TBL_ALPHA2 ... */
function makeAlias(prefix, index) {
  const greek = GREEK[index % GREEK.length];
  const cycle = Math.floor(index / GREEK.length);
  return `${prefix}_${greek}${cycle > 0 ? cycle + 1 : ''}`;
}

// ── Oracle 내장 식별자 (치환 제외) ────────────────────
const BUILTIN_SKIP = new Set([
  // 타입
  'NUMBER','VARCHAR2','VARCHAR','CHAR','DATE','BOOLEAN','INTEGER',
  'PLS_INTEGER','BINARY_INTEGER','LONG','RAW','ROWID','CLOB','BLOB',
  'SYS_REFCURSOR','REFCURSOR','NVARCHAR2','NCHAR','TIMESTAMP',
  'INTERVAL','FLOAT','REAL','DOUBLE','SMALLINT','NATURAL',
  // 내장 함수/상수
  'SYSDATE','SYSTIMESTAMP','USER','DUAL','ROWNUM','ROWCOUNT',
  'SQLCODE','SQLERRM','SQL','TRUE','FALSE','NULL',
  'NVL','NVL2','DECODE','COALESCE','CASE','GREATEST','LEAST',
  'TO_CHAR','TO_DATE','TO_NUMBER','TRUNC','ROUND','MOD','ABS',
  'LENGTH','SUBSTR','INSTR','TRIM','LTRIM','RTRIM','UPPER','LOWER',
  'REPLACE','LPAD','RPAD','CHR','ASCII','CONCAT','INITCAP',
  'COUNT','SUM','AVG','MAX','MIN','MONTHS_BETWEEN','ADD_MONTHS',
  'LAST_DAY','NEXT_DAY','EXTRACT','SYSDATE',
  'RAISE_APPLICATION_ERROR','DBMS_OUTPUT','DBMS_UTILITY',
  'NEXTVAL','CURRVAL',
  // 예외
  'NO_DATA_FOUND','TOO_MANY_ROWS','DUP_VAL_ON_INDEX',
  'ZERO_DIVIDE','VALUE_ERROR','OTHERS',
  // 의사 컬럼/키워드
  'FOUND','NOTFOUND','ISOPEN','COUNT','FIRST','LAST','NEXT','PRIOR',
  'ROWTYPE','TYPE','NEW','OLD','INSERTING','UPDATING','DELETING',
]);

// ── 이름 추출기 ────────────────────────────────────────

/**
 * 소스 코드를 파싱해서 식별자를 카테고리별로 분류
 * @returns {Map<string, {original:string, category:string, occurrences:number}>}
 */
export function extractNames(code) {
  const tokens = tokenize(code);
  const sigs = significantTokens(tokens);
  const names = new Map(); // upperName → {original, category, occurrences}

  function addName(tok, category) {
    if (!tok || tok.type !== TokenType.IDENTIFIER) return;
    const upper = tok.value.toUpperCase();
    if (BUILTIN_SKIP.has(upper)) return;
    if (upper.length <= 1) return;
    if (names.has(upper)) {
      names.get(upper).occurrences++;
      // 카테고리 우선순위: TABLE > PROCEDURE > FUNCTION > 나머지
      const priority = { TABLE:6, PROCEDURE:5, FUNCTION:4, TRIGGER:3, PACKAGE:3, SEQUENCE:2, CURSOR:2, TYPE:2, COLUMN:1, VARIABLE:1 };
      const existing = names.get(upper);
      if ((priority[category] || 0) > (priority[existing.category] || 0)) {
        existing.category = category;
      }
    } else {
      names.set(upper, { original: tok.value, category, occurrences: 1 });
    }
  }

  let i = 0;
  while (i < sigs.length) {
    const tok = sigs[i];
    const up = tok.value.toUpperCase();

    // CREATE [OR REPLACE] 뒤 오브젝트 종류
    if (up === 'CREATE') {
      i++;
      if (i < sigs.length && sigs[i].value.toUpperCase() === 'OR') i++;
      if (i < sigs.length && sigs[i].value.toUpperCase() === 'REPLACE') i++;
      if (i < sigs.length) {
        const kind = sigs[i].value.toUpperCase();
        i++;
        if (kind === 'PROCEDURE' && i < sigs.length) {
          addName(sigs[i], 'PROCEDURE'); i++;
        } else if (kind === 'FUNCTION' && i < sigs.length) {
          addName(sigs[i], 'FUNCTION'); i++;
        } else if (kind === 'TRIGGER' && i < sigs.length) {
          addName(sigs[i], 'TRIGGER'); i++;
        } else if (kind === 'PACKAGE' && i < sigs.length) {
          if (sigs[i].value.toUpperCase() === 'BODY') {
            i++;
            if (i < sigs.length) { addName(sigs[i], 'PACKAGE'); i++; }
          } else {
            addName(sigs[i], 'PACKAGE'); i++;
          }
        } else if (kind === 'TYPE' && i < sigs.length) {
          addName(sigs[i], 'TYPE'); i++;
        } else if (kind === 'SEQUENCE' && i < sigs.length) {
          addName(sigs[i], 'SEQUENCE'); i++;
        }
      }
      continue;
    }

    // FROM / JOIN → 테이블명
    if (['FROM','JOIN','INNER','LEFT','RIGHT','FULL','CROSS'].includes(up)) {
      if (up !== 'FROM' && i + 1 < sigs.length) {
        const next = sigs[i+1].value.toUpperCase();
        if (['JOIN','OUTER'].includes(next)) { i += 2; } else { i++; }
      } else { i++; }
      // 콤마로 구분된 테이블 목록
      while (i < sigs.length) {
        if (sigs[i].type === TokenType.IDENTIFIER) {
          // schema.table 처리
          if (i + 2 < sigs.length && sigs[i+1].value === '.') {
            i += 2; // schema 건너뜀
            addName(sigs[i], 'TABLE');
          } else {
            const nextUp = (sigs[i+1]?.value || '').toUpperCase();
            if (!['ON','WHERE','GROUP','ORDER','HAVING','SET','INTO','JOIN','LEFT','RIGHT','INNER','FULL','CROSS','LOOP','AS'].includes(sigs[i].value.toUpperCase())) {
              addName(sigs[i], 'TABLE');
            }
          }
        }
        i++;
        if (i < sigs.length && sigs[i].value === ',') { i++; continue; }
        break;
      }
      continue;
    }

    // INSERT INTO / MERGE INTO / UPDATE → 테이블명
    if (up === 'INSERT') {
      i++;
      if (i < sigs.length && sigs[i].value.toUpperCase() === 'INTO') i++;
      if (i < sigs.length) { addName(sigs[i], 'TABLE'); }
      i++;
      continue;
    }
    if (up === 'UPDATE') {
      i++;
      if (i < sigs.length && sigs[i].type === TokenType.IDENTIFIER) {
        addName(sigs[i], 'TABLE');
      }
      i++;
      continue;
    }
    if (up === 'DELETE') {
      i++;
      if (i < sigs.length && sigs[i].value.toUpperCase() === 'FROM') i++;
      if (i < sigs.length) { addName(sigs[i], 'TABLE'); }
      i++;
      continue;
    }
    if (up === 'MERGE') {
      i++;
      if (i < sigs.length && sigs[i].value.toUpperCase() === 'INTO') i++;
      if (i < sigs.length) { addName(sigs[i], 'TABLE'); }
      i++;
      continue;
    }

    // SEQUENCE: seq_xxx.NEXTVAL / CURRVAL 패턴
    if (tok.type === TokenType.IDENTIFIER) {
      if (i + 2 < sigs.length && sigs[i+1].value === '.') {
        const attr = sigs[i+2].value.toUpperCase();
        if (['NEXTVAL','CURRVAL'].includes(attr)) {
          addName(tok, 'SEQUENCE');
          i += 3;
          continue;
        }
      }
    }

    // CURSOR 이름
    if (up === 'CURSOR') {
      i++;
      if (i < sigs.length && sigs[i].type === TokenType.IDENTIFIER) {
        addName(sigs[i], 'CURSOR');
      }
      i++;
      continue;
    }

    // DECLARE 섹션 변수: 식별자 뒤에 타입 키워드가 오는 패턴
    // (단순화: CONSTANT / %TYPE / %ROWTYPE 앞에 오는 식별자)
    if (tok.type === TokenType.IDENTIFIER) {
      const next1Up = (sigs[i+1]?.value || '').toUpperCase();
      const next2Up = (sigs[i+2]?.value || '').toUpperCase();
      if (next1Up === 'CONSTANT') {
        addName(tok, 'VARIABLE');
      } else if (sigs[i+1]?.value === '%' && ['TYPE','ROWTYPE'].includes(next2Up)) {
        addName(tok, 'VARIABLE');
      } else if (['NUMBER','VARCHAR2','VARCHAR','CHAR','DATE','BOOLEAN','INTEGER','PLS_INTEGER','CLOB','BLOB'].includes(next1Up)) {
        // 변수 선언 패턴
        addName(tok, 'VARIABLE');
      }
    }

    // SELECT 컬럼 추출 (SELECT 뒤 ~ FROM 전)
    if (up === 'SELECT') {
      i++;
      while (i < sigs.length && sigs[i].value.toUpperCase() !== 'FROM') {
        if (sigs[i].type === TokenType.IDENTIFIER) {
          const nextUp = (sigs[i+1]?.value || '').toUpperCase();
          // alias.col 패턴에서 col만
          if (sigs[i+1]?.value === '.') {
            i += 2; // alias 건너뜀
            if (i < sigs.length && sigs[i].type === TokenType.IDENTIFIER
                && sigs[i].value !== '*') {
              addName(sigs[i], 'COLUMN');
            }
          } else if (sigs[i].value !== '*' && !['AS','DISTINCT','ALL'].includes(nextUp) && nextUp !== 'AS') {
            // 내장함수 호출이 아닌 순수 컬럼
            if (sigs[i+1]?.value !== '(') {
              addName(sigs[i], 'COLUMN');
            }
          }
        }
        i++;
      }
      continue;
    }

    // UPDATE SET 컬럼
    if (up === 'SET') {
      i++;
      while (i < sigs.length) {
        const setTok = sigs[i].value.toUpperCase();
        if (['WHERE','RETURNING','FROM'].includes(setTok)) break;
        if (sigs[i].type === TokenType.IDENTIFIER) {
          const nx = sigs[i+1]?.value;
          if (nx === '=' || nx === ',') {
            addName(sigs[i], 'COLUMN');
          }
        }
        i++;
      }
      continue;
    }

    // INSERT 컬럼 목록 ( col, col, ... )
    if (up === 'VALUES' || up === 'INTO') {
      // handled elsewhere
    }

    i++;
  }

  return names;
}

/**
 * 매핑 테이블 생성
 * @param {Map} names - extractNames() 결과
 * @returns {Array<{id, original, upper, category, alias, enabled}>}
 */
export function generateMapping(names) {
  const counters = {}; // category → index
  const rows = [];
  const sorted = Array.from(names.entries())
    .sort((a, b) => {
      const catOrder = { TABLE:0, PROCEDURE:1, FUNCTION:2, TRIGGER:3, PACKAGE:4, SEQUENCE:5, CURSOR:6, TYPE:7, COLUMN:8, VARIABLE:9 };
      return (catOrder[a[1].category] ?? 99) - (catOrder[b[1].category] ?? 99)
             || a[0].localeCompare(b[0]);
    });

  for (const [upper, info] of sorted) {
    const cat = info.category;
    const prefix = PREFIXES[cat] || 'IDN';
    if (counters[cat] === undefined) counters[cat] = 0;
    const alias = makeAlias(prefix, counters[cat]++);
    rows.push({
      id: upper,
      original: info.original,
      upper,
      category: cat,
      alias,
      occurrences: info.occurrences,
      enabled: true,
    });
  }
  return rows;
}

/**
 * 익명화: 원본 코드 → 가명 코드
 * @param {string} code - 원본 PL/SQL
 * @param {Array} mapping - generateMapping() 결과 (enabled=true인 것만 적용)
 * @returns {string}
 */
export function anonymize(code, mapping) {
  let result = code;
  // 치환 순서: 긴 이름 먼저 (부분 일치 방지)
  const active = mapping
    .filter(m => m.enabled)
    .sort((a, b) => b.original.length - a.original.length);

  for (const m of active) {
    // 대소문자 무관, 단어 경계 매칭
    const escaped = m.upper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-zA-Z0-9_#$])${escaped}(?![a-zA-Z0-9_#$])`, 'gi');
    result = result.replace(re, (match) => {
      // 원본 대소문자 패턴 보존
      if (match === match.toUpperCase()) return m.alias.toUpperCase();
      if (match === match.toLowerCase()) return m.alias.toLowerCase();
      return m.alias;
    });
  }
  return result;
}

/**
 * 복원: 가명 코드 → 원본 이름 복원
 * @param {string} anonymizedCode - AI가 반환한 익명 코드
 * @param {Array} mapping - 저장된 매핑 데이터
 * @returns {string}
 */
export function restore(anonymizedCode, mapping) {
  let result = anonymizedCode;
  // 긴 alias 먼저
  const active = mapping
    .filter(m => m.enabled)
    .sort((a, b) => b.alias.length - a.alias.length);

  for (const m of active) {
    const escaped = m.alias.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-zA-Z0-9_#$])${escaped}(?![a-zA-Z0-9_#$])`, 'gi');
    result = result.replace(re, (match) => {
      if (match === match.toUpperCase()) return m.original.toUpperCase();
      if (match === match.toLowerCase()) return m.original.toLowerCase();
      return m.original;
    });
  }
  return result;
}
