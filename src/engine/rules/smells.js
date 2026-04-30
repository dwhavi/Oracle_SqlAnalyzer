/**
 * Code Smell 탐지 규칙 — S001 ~ S013
 *
 * v2: rawText regex 대신 AST 구조 기반 감지
 */

/** @param {Object} obj - AST 오브젝트 */
/** @param {string} rawText - 원본 소스 코드 */
export function detectSmells(obj, rawText) {
  const smells = [];
  const allFlow = flattenFlow(obj.flow || []);
  const variables = obj.variables || [];
  const params = obj.params || [];
  const flowTokens = collectFlowTokens(obj.flow || []);

  // S001: SELECT *
  const selectStarDml = allFlow.find(n => n.type === 'DML' && n.operation === 'SELECT' && n.hasStar);
  if (selectStarDml) {
    smells.push({
      id: 'S001',
      severity: 'WARNING',
      label: 'SELECT * 사용 감지',
      desc: '명시적 컬럼 목록을 지정하는 것이 유지보수성과 성능에 유리합니다.',
      line: selectStarDml.line,
    });
  }

  // S002: WHEN OTHERS THEN NULL (예외 무시)
  const excBlocks = allFlow.filter(n => n.type === 'ExceptionBlock');
  for (const excBlock of excBlocks) {
    for (const handler of (excBlock.handlers || [])) {
      if (handler.exception.toUpperCase().includes('OTHERS')) {
        const body = handler.body || [];
        const hasOnlySkippable = body.length === 0 || body.every(n => n.type === undefined);
        if (hasOnlySkippable) {
          smells.push({
            id: 'S002',
            severity: 'DANGER',
            label: 'WHEN OTHERS THEN NULL — 예외 무시',
            desc: '예외를 완전히 무시하는 위험한 패턴입니다. 최소한 로깅 처리가 필요합니다.',
            line: excBlock.line || obj.line,
          });
          break;
        }
      }
    }
  }

  // S003: CURSOR 단순 루프 (BULK COLLECT 없이)
  const cursorVar = variables.find(v => v.type === 'CURSOR');
  const hasBulk = flowTokens.includes('BULK');
  if (cursorVar && !hasBulk) {
    smells.push({
      id: 'S003',
      severity: 'INFO',
      label: 'CURSOR 단순 루프 사용',
      desc: '대량 데이터 처리 시 BULK COLLECT + FORALL 사용을 검토하세요.',
      line: cursorVar.line || obj.line,
    });
  }

  // S004: 하드코딩 숫자 리터럴 다수
  const literalCount = countHardcodedLiterals(allFlow);
  if (literalCount >= 3) {
    smells.push({
      id: 'S004',
      severity: 'INFO',
      label: '하드코딩 리터럴 다수 감지',
      desc: '반복 사용되는 숫자 리터럴은 CONSTANT 상수 또는 바인드 변수로 교체를 권장합니다.',
      line: obj.line,
    });
  }

  // S005: EXCEPTION WHEN OTHERS without RAISE or logging
  for (const excBlock of excBlocks) {
    for (const handler of (excBlock.handlers || [])) {
      if (handler.exception.toUpperCase().includes('OTHERS')) {
        const body = handler.body || [];
        const bodyFlow = flattenFlow(body);
        const hasRaise = bodyFlow.some(n => n.type === 'Raise');
        const hasCall = bodyFlow.some(n => n.type === 'Call' && /DBMS_OUTPUT|DBMS_UTILITY|LOG/i.test(n.name));
        if (!hasRaise && !hasCall && body.length > 0) {
          smells.push({
            id: 'S005',
            severity: 'WARNING',
            label: 'OTHERS 예외 처리 후 재발생(RAISE) 미실행',
            desc: 'WHEN OTHERS 처리 후 RAISE를 통해 예외를 상위로 전파하거나, 예외 정보를 로깅하는 것이 좋습니다.',
            line: excBlock.line || obj.line,
          });
          break;
        }
      }
    }
  }

  // S006: EXECUTE IMMEDIATE (동적 SQL)
  const execImmNode = allFlow.find(n => n.type === 'ExecuteImmediate');
  if (execImmNode) {
    const hasSafeExec = allFlow.some(n => n.type === 'ExecuteImmediate' && n.using && n.using.length > 0);
    if (!hasSafeExec) {
      smells.push({
        id: 'S006',
        severity: 'WARNING',
        label: '바인드 변수 없는 동적 SQL 사용',
        desc: '동적 SQL(EXECUTE IMMEDIATE)은 SQL 인젝션 위험이 있으므로 USING 절로 바인드 변수를 사용하는 것을 권장합니다.',
        line: execImmNode.line,
      });
    }
  }

  // S007: COMMIT inside LOOP
  const loops = allFlow.filter(n => n.type === 'Loop');
  let commitInLoopLine = null;
  for (const loop of loops) {
    const loopBody = flattenFlow(loop.body || []);
    const cNode = loopBody.find(n => n.type === 'Transaction' && n.operation === 'COMMIT');
    if (cNode) {
      commitInLoopLine = cNode.line || loop.line;
      break;
    }
  }
  if (commitInLoopLine) {
    smells.push({
      id: 'S007',
      severity: 'WARNING',
      label: '루프 내 COMMIT 사용',
      desc: '반복문 내에서 건별 커밋을 수행하면 성능이 크게 저하됩니다. 루프 종료 후 일괄 커밋을 권장합니다.',
      line: commitInLoopLine,
    });
  }

  // S008: 미사용 변수 감지 (Dead code)
  const unusedVars = [];
  let unusedLine = obj.line;
  if (rawText) {
    const bodyText = getBodyRawText(rawText);
    for (const v of variables) {
      if (v.type === 'Variable' && v.name) {
        // 이름 뒤에 경계가 있는 정규식으로 본문 내 사용 여부 확인
        const regex = new RegExp('\\b' + v.name + '\\b', 'i');
        if (!regex.test(bodyText)) {
          unusedVars.push(v.name);
          unusedLine = v.line || unusedLine;
        }
      }
    }
  }
  if (unusedVars.length > 0) {
    smells.push({
      id: 'S008',
      severity: 'INFO',
      label: '미사용 변수 감지',
      desc: `선언되었으나 본문에서 사용되지 않는 변수가 있습니다: ${unusedVars.join(', ')}`,
      line: unusedLine,
    });
  }

  // S009: 과도한 중첩 (Depth > 4)
  const maxDepth = calcMaxDepth(obj.flow || []);
  if (maxDepth > 4) {
    smells.push({
      id: 'S009',
      severity: 'WARNING',
      label: '과도한 블록 중첩 (Depth > 4)',
      desc: 'IF/LOOP 블록이 너무 깊게 중첩되어 가독성이 떨어집니다. 서브프로그램 분리를 검토하세요.',
      line: obj.line,
    });
  }

  // S010: TO_DATE 포맷 마스크 누락
  if (rawText) {
    // TO_DATE('...', 포맷) 형태가 아닌, 파라미터가 1개인 경우 탐지
    const toDateMatches = rawText.match(/TO_DATE\s*\(\s*[^,]+\s*\)/gi);
    if (toDateMatches && toDateMatches.length > 0) {
      smells.push({
        id: 'S010',
        severity: 'WARNING',
        label: 'TO_DATE 포맷 마스크 누락',
        desc: '포맷 마스크 없는 TO_DATE 사용은 NLS_DATE_FORMAT 설정에 의존하게 되어 런타임 오류 위험이 있습니다.',
        line: obj.line,
      });
    }
  }

  // S011: EXCEPTION 블록 누락
  if (['Procedure', 'Function', 'Trigger'].includes(obj.type)) {
    if (!obj.exceptions || obj.exceptions.length === 0) {
      smells.push({
        id: 'S011',
        severity: 'INFO',
        label: '최상위 EXCEPTION 블록 없음',
        desc: '프로그램 최상위에 예외 처리 블록이 없습니다. 예상치 못한 오류 발생 시 처리가 불가능합니다.',
        line: obj.line,
      });
    }
  }

  // S012: OUT 파라미터 미설정 가능성
  const outParams = params.filter(p => p.direction.includes('OUT'));
  if (outParams.length > 0 && rawText) {
    const bodyText = getBodyRawText(rawText);
    const unsetParams = [];
    for (const p of outParams) {
      // 파라미터에 값이 할당되는지 (:= 또는 INTO 등) 간단히 확인
      const assignRegex = new RegExp('\\b' + p.name + '\\b\\s*(:=|INTO)', 'i');
      if (!assignRegex.test(bodyText) && !bodyText.toUpperCase().includes('INTO ' + p.name.toUpperCase())) {
        unsetParams.push(p.name);
      }
    }
    if (unsetParams.length > 0) {
      smells.push({
        id: 'S012',
        severity: 'WARNING',
        label: 'OUT 파라미터 미할당 가능성',
        desc: `OUT 파라미터에 값을 할당하는 코드가 명확히 보이지 않습니다: ${unsetParams.join(', ')}`,
        line: obj.line,
      });
    }
  }

  // S013: SELECT COUNT(*) 존재 여부 체크
  if (rawText && /SELECT\s+COUNT\s*\(\s*\*\s*\)\s+INTO/i.test(rawText)) {
    // 흐름도에서 EXISTS 대신 COUNT(*)를 사용했는지 확인
    smells.push({
      id: 'S013',
      severity: 'INFO',
      label: 'SELECT COUNT(*) 사용 (존재 확인용)',
      desc: '단순 존재 여부 확인을 위한 COUNT(*)는 비효율적일 수 있습니다. ROWNUM=1 또는 EXISTS 사용을 검토하세요.',
      line: obj.line,
    });
  }

  return smells;
}

/** 흐름 트리의 최대 깊이 계산 */
function calcMaxDepth(nodes) {
  if (!nodes || nodes.length === 0) return 0;
  let max = 0;
  for (const n of nodes) {
    let childDepth = 0;
    if (n.body) childDepth = Math.max(childDepth, calcMaxDepth(n.body));
    if (n.branches) {
      for (const b of n.branches) {
        if (b.body) childDepth = Math.max(childDepth, calcMaxDepth(b.body));
      }
    }
    if (n.whenClauses) {
      for (const c of n.whenClauses) {
        if (c.body) childDepth = Math.max(childDepth, calcMaxDepth(c.body));
      }
    }
    if (n.elseBody) childDepth = Math.max(childDepth, calcMaxDepth(n.elseBody));
    if (n.handlers) {
      for (const h of n.handlers) {
        if (h.body) childDepth = Math.max(childDepth, calcMaxDepth(h.body));
      }
    }
    max = Math.max(max, childDepth);
  }
  return 1 + max;
}

/** BEGIN 이후의 본문 텍스트만 추출 (간단 구현) */
function getBodyRawText(rawText) {
  const upper = rawText.toUpperCase();
  const beginIdx = upper.indexOf('BEGIN');
  if (beginIdx !== -1) {
    return rawText.substring(beginIdx);
  }
  return rawText;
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

/** flow 트리에서 토큰 수집 */
function collectFlowTokens(nodes) {
  const tokens = [];
  for (const n of nodes) {
    if (n.type === 'DML' && n.operation) tokens.push(n.operation);
    if (n.type === 'Transaction' && n.operation) tokens.push(n.operation);
    if (n.type === 'Call' && n.name) tokens.push(n.name);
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

/** 하드코딩 숫자 리터럴 카운트 (조건문, DML 내) */
function countHardcodedLiterals(flowNodes) {
  let count = 0;
  for (const n of flowNodes) {
    if (n.type === 'If' || n.type === 'ElsIf') {
      const cond = n.condition || '';
      const nums = cond.match(/\b[1-9][0-9]{2,}\b/g) || [];
      count += nums.length;
    }
  }
  return count;
}
