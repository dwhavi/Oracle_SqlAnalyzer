/**
 * 패턴 규칙 — R001 ~ R015
 * 각 규칙은 AST 오브젝트를 받아 매칭되면 PatternMatch 반환
 *
 * v2: rawText regex 대신 AST 구조 기반 감지 (일부 키워드는 rawText 활용)
 */

/** @param {Object} obj - AST 오브젝트 */
/** @param {string} rawText - 원본 소스 코드 */
export function detectPatterns(obj, rawText) {
  const matches = [];

  const allFlow = flattenFlow(obj.flow || []);
  const allDml = obj.dmlOps || [];
  const variables = obj.variables || [];
  const exceptions = obj.exceptions || [];
  const flowTokens = collectFlowTokens(obj.flow || []);

  // R001: CURSOR + FOR LOOP 패턴
  const hasCursor = variables.some(v => v.type === 'CURSOR');
  const forLoop = allFlow.find(n => n.type === 'Loop' && n.subType === 'FOR');
  if (hasCursor && forLoop) {
    matches.push({ id: 'R001', label: 'CURSOR FOR LOOP 패턴', desc: '커서를 이용한 행 반복 처리 패턴입니다.', line: forLoop.line });
  }

  // R002: BULK COLLECT + FORALL 패턴
  const bulkNode = allFlow.find(n => n.type === 'DML' && (n.bulkCollect || (n.operation && n.operation.includes('BULK'))));
  const hasBulkCollect = flowTokens.includes('BULK') || (rawText && rawText.toUpperCase().includes('BULK COLLECT'));
  const hasForall = flowTokens.includes('FORALL') || (rawText && rawText.toUpperCase().includes('FORALL'));
  if (hasBulkCollect && hasForall) {
    matches.push({ id: 'R002', label: 'BULK COLLECT + FORALL 패턴', desc: '대량 데이터 일괄 처리 패턴으로 성능 최적화에 효과적입니다.', line: bulkNode ? bulkNode.line : obj.line });
  }

  // R003: EXCEPTION WHEN OTHERS 처리
  const excNode = allFlow.find(n => n.type === 'ExceptionBlock' && n.handlers && n.handlers.some(h => h.exception.toUpperCase().includes('OTHERS')));
  if (exceptions.some(e => e.toUpperCase().includes('OTHERS'))) {
    matches.push({ id: 'R003', label: 'EXCEPTION WHEN OTHERS 처리', desc: '일반 예외 처리 블록이 존재합니다. 예외 정보 손실 가능성을 검토하세요.', line: excNode ? excNode.line : obj.line });
  }

  // R004: SELECT INTO 패턴
  const selectDml = allFlow.find(d => d.type === 'DML' && d.operation === 'SELECT');
  if (selectDml && rawText && rawText.toUpperCase().includes('INTO')) {
    matches.push({ id: 'R004', label: 'SELECT INTO 패턴', desc: '단일 행 조회 후 변수에 저장하는 패턴입니다.', line: selectDml.line });
  }

  // R005: MERGE INTO (UPSERT) 패턴
  const mergeDml = allFlow.find(d => d.type === 'DML' && d.operation === 'MERGE');
  if (mergeDml) {
    matches.push({ id: 'R005', label: 'MERGE INTO (UPSERT) 패턴', desc: 'UPSERT 패턴으로 INSERT 또는 UPDATE를 조건부 실행합니다.', line: mergeDml.line });
  }

  // R006: PRAGMA AUTONOMOUS_TRANSACTION
  const hasPragmaAT = flowTokens.includes('AUTONOMOUS_TRANSACTION') ||
    variables.some(v => v.dataType && v.dataType.toUpperCase().includes('AUTONOMOUS_TRANSACTION')) ||
    (rawText && rawText.toUpperCase().includes('AUTONOMOUS_TRANSACTION'));
  if (hasPragmaAT) {
    matches.push({ id: 'R006', label: 'PRAGMA AUTONOMOUS_TRANSACTION', desc: '독립 트랜잭션 선언 - 주로 로깅 목적으로 사용됩니다.', line: obj.line });
  }

  // R007: COMMIT / ROLLBACK 제어
  const commitNode = allFlow.find(n => n.type === 'Transaction' && n.operation === 'COMMIT');
  const rollbackNode = allFlow.find(n => n.type === 'Transaction' && n.operation.startsWith('ROLLBACK'));
  if (commitNode && rollbackNode) {
    matches.push({ id: 'R007', label: 'COMMIT / ROLLBACK 제어', desc: '트랜잭션 명시적 제어 패턴이 존재합니다.', line: commitNode.line });
  }

  // R008: RETURN 구문 (함수)
  const retNode = allFlow.find(n => n.type === 'Return');
  if (obj.type === 'Function' && retNode) {
    matches.push({ id: 'R008', label: 'RETURN 구문', desc: '함수 반환 값 처리가 포함되어 있습니다.', line: retNode.line });
  }

  // R009: PIPELINED FUNCTION
  if (obj.type === 'Function' && obj.returnType && obj.returnType.toUpperCase().includes('PIPELINED')) {
    matches.push({ id: 'R009', label: 'PIPELINED FUNCTION', desc: '파이프라인 테이블 함수로, 데이터를 한 행씩 반환하여 메모리 효율을 높입니다.', line: obj.line });
  }

  // R010: EXECUTE IMMEDIATE ... USING
  const execImm = allFlow.find(n => n.type === 'ExecuteImmediate' && n.using && n.using.length > 0);
  if (execImm) {
    matches.push({ id: 'R010', label: 'EXECUTE IMMEDIATE ... USING', desc: '바인드 변수를 사용하는 동적 SQL로, SQL 인젝션을 방지하는 올바른 패턴입니다.', line: execImm.line });
  }

  // R011: SAVEPOINT + ROLLBACK TO
  const savepointNode = allFlow.find(n => n.type === 'Transaction' && n.operation === 'SAVEPOINT');
  const rollbackToNode = allFlow.find(n => n.type === 'Transaction' && n.operation === 'ROLLBACK TO');
  if (savepointNode && rollbackToNode) {
    matches.push({ id: 'R011', label: 'SAVEPOINT + ROLLBACK TO', desc: '부분 롤백 패턴으로 트랜잭션의 일부만 취소합니다.', line: savepointNode.line });
  }

  // R012: CURSOR%NOTFOUND / %FOUND
  if (rawText && (rawText.toUpperCase().includes('%NOTFOUND') || rawText.toUpperCase().includes('%FOUND'))) {
    matches.push({ id: 'R012', label: '명시적 커서 속성 사용', desc: '%NOTFOUND 또는 %FOUND를 활용하여 커서 상태를 제어합니다.', line: obj.line });
  }

  // R013: DBMS_OUTPUT.PUT_LINE
  const dbmsOut = allFlow.find(n => n.type === 'Call' && n.name && n.name.toUpperCase().startsWith('DBMS_OUTPUT.PUT_LINE'));
  if (dbmsOut) {
    matches.push({ id: 'R013', label: 'DBMS_OUTPUT.PUT_LINE 사용', desc: '디버깅 출력이 포함되어 있습니다. 프로덕션 코드에서는 제거가 권장됩니다.', line: dbmsOut.line });
  }

  // R014: REF CURSOR / SYS_REFCURSOR
  const refCursor = variables.find(v => v.dataType && (v.dataType.toUpperCase().includes('SYS_REFCURSOR') || v.dataType.toUpperCase().includes('REF CURSOR')));
  if (refCursor) {
    matches.push({ id: 'R014', label: 'REF CURSOR 사용', desc: '동적 커서 처리를 위한 REF CURSOR가 사용되었습니다.', line: refCursor.line || obj.line });
  }

  // R015: PRAGMA EXCEPTION_INIT
  const excInitVar = variables.find(v => v.dataType && v.dataType.toUpperCase().includes('EXCEPTION_INIT'));
  const hasExceptionInit = excInitVar || (rawText && rawText.toUpperCase().includes('EXCEPTION_INIT'));
  if (hasExceptionInit) {
    matches.push({ id: 'R015', label: 'PRAGMA EXCEPTION_INIT', desc: '사용자 정의 예외를 특정 오라클 에러 코드에 매핑합니다.', line: excInitVar ? excInitVar.line : obj.line });
  }

  return matches;
}

/** flow 트리를 재귀적으로 평탄화 */
function flattenFlow(nodes) {
  const result = [];
  for (const n of nodes) {
    result.push(n);
    if (n.body) result.push(...flattenFlow(n.body));
    if (n.branches) {
      for (const b of n.branches) {
        result.push(b);
        if (b.body) result.push(...flattenFlow(b.body));
      }
    }
    if (n.whenClauses) {
      for (const c of n.whenClauses) {
        if (c.body) result.push(...flattenFlow(c.body));
      }
    }
    if (n.elseBody) result.push(...flattenFlow(n.elseBody));
    if (n.handlers) {
      for (const h of n.handlers) {
        if (h.body) result.push(...flattenFlow(h.body));
      }
    }
    if (n.children) result.push(...flattenFlow(n.children));
  }
  return result;
}

/** flow 트리에서 의미 있는 토큰 값을 수집 (키워드 감지용) */
function collectFlowTokens(nodes) {
  const tokens = [];
  for (const n of nodes) {
    if (n.type === 'DML' && n.operation) tokens.push(n.operation);
    if (n.type === 'Transaction' && n.operation) tokens.push(n.operation);
    if (n.type === 'Call' && n.name) tokens.push(n.name);
    // 재귀
    if (n.body) tokens.push(...collectFlowTokens(n.body));
    if (n.branches) {
      for (const b of n.branches) {
        if (b.body) tokens.push(...collectFlowTokens(b.body));
      }
    }
    if (n.handlers) {
      for (const h of n.handlers) {
        if (h.body) tokens.push(...collectFlowTokens(h.body));
      }
    }
    if (n.whenClauses) {
      for (const c of n.whenClauses) {
        if (c.body) tokens.push(...collectFlowTokens(c.body));
      }
    }
    if (n.elseBody) tokens.push(...collectFlowTokens(n.elseBody));
  }
  return tokens;
}
