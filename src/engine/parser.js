/**
 * PL/SQL Parser — 구문 분석기
 * 토큰 배열 → AST(추상 구문 트리) 생성
 *
 * v2: IF/ELSIF/ELSE, LOOP, CASE 블록을 재귀적으로 파싱하여
 *     진정한 트리 구조의 AST를 생성합니다.
 */

import { TokenType, significantTokens } from './lexer.js';

/**
 * @param {Array} rawTokens - lexer.tokenize() 결과
 * @returns {Object} AST 루트 노드
 */
export function parse(rawTokens) {
  const tokens = significantTokens(rawTokens);
  let pos = 0;

  function peek(offset = 0) {
    return tokens[pos + offset] || { type: TokenType.EOF, value: '' };
  }
  function consume() {
    return tokens[pos++] || { type: TokenType.EOF, value: '' };
  }
  function upper(offset = 0) {
    return peek(offset).value.toUpperCase();
  }

  const ast = {
    type: 'Program',
    objects: [],
    raw: rawTokens,
  };

  while (peek().type !== TokenType.EOF) {
    const obj = parseTopLevel();
    if (obj) ast.objects.push(obj);
    else consume(); // skip unrecognized tokens
  }

  return ast;

  // ── 최상위 오브젝트 파싱 ──────────────────────────────
  function parseTopLevel() {
    if (upper() === 'CREATE') {
      const createTok = consume();
      if (upper() === 'OR') { consume(); consume(); } // OR REPLACE

      const kind = upper();
      if (kind === 'PROCEDURE') return parseProcedure(createTok.line);
      if (kind === 'FUNCTION') return parseFunction(createTok.line);
      if (kind === 'TRIGGER') return parseTrigger(createTok.line);
      if (kind === 'PACKAGE') return parsePackage(createTok.line);
      if (kind === 'TYPE') return parseType(createTok.line);
    }
    return null;
  }

  // ── PROCEDURE 파싱 ────────────────────────────────────
  function parseProcedure(startLine) {
    consume(); // PROCEDURE
    const nameTok = consume();
    const node = {
      type: 'Procedure',
      name: nameTok.value,
      line: startLine || nameTok.line,
      params: [],
      variables: [],
      dmlOps: [],
      calls: [],
      flow: [],
      exceptions: [],
      comments: [],
    };
    node.params = parseParams();
    while (upper() !== 'BEGIN' && upper() !== 'IS' && upper() !== 'AS' && peek().type !== TokenType.EOF) consume();
    if (upper() === 'IS' || upper() === 'AS') consume();
    node.variables = parseDeclarations();
    node.flow = parseBlock(node);
    return node;
  }

  // ── FUNCTION 파싱 ─────────────────────────────────────
  function parseFunction(startLine) {
    consume(); // FUNCTION
    const nameTok = consume();
    const node = {
      type: 'Function',
      name: nameTok.value,
      line: startLine || nameTok.line,
      params: [],
      returnType: '',
      variables: [],
      dmlOps: [],
      calls: [],
      flow: [],
      exceptions: [],
      comments: [],
    };
    node.params = parseParams();
    while (upper() !== 'RETURN' && upper() !== 'IS' && upper() !== 'AS' && peek().type !== TokenType.EOF) consume();
    if (upper() === 'RETURN') {
      consume();
      node.returnType = collectUntil(['IS', 'AS', 'BEGIN']);
    }
    if (upper() === 'IS' || upper() === 'AS') consume();
    node.variables = parseDeclarations();
    node.flow = parseBlock(node);
    return node;
  }

  // ── TRIGGER 파싱 ──────────────────────────────────────
  function parseTrigger(startLine) {
    consume(); // TRIGGER
    const nameTok = consume();
    const node = {
      type: 'Trigger',
      name: nameTok.value,
      line: startLine || nameTok.line,
      timing: '',
      event: '',
      tableName: '',
      variables: [],
      dmlOps: [],
      calls: [],
      flow: [],
      exceptions: [],
    };
    if (['BEFORE', 'AFTER', 'INSTEAD'].includes(upper())) {
      node.timing = consume().value.toUpperCase();
      if (node.timing === 'INSTEAD' && upper() === 'OF') { consume(); node.timing = 'INSTEAD OF'; }
    }
    const evTokens = [];
    while (upper() !== 'ON' && peek().type !== TokenType.EOF) {
      evTokens.push(consume().value.toUpperCase());
    }
    node.event = evTokens.filter(v => v !== 'OR').join(' | ');
    if (upper() === 'ON') {
      consume();
      node.tableName = consume().value;
    }
    // skip FOR EACH ROW etc.
    while (upper() !== 'BEGIN' && upper() !== 'DECLARE' && peek().type !== TokenType.EOF) consume();
    if (upper() === 'DECLARE') {
      consume();
      node.variables = parseDeclarations();
    }
    node.flow = parseBlock(node);
    return node;
  }

  // ── PACKAGE 파싱 ─────────────────────────────────────
  function parsePackage(startLine) {
    consume(); // PACKAGE
    let packageType = 'Package';
    if (upper() === 'BODY') { consume(); packageType = 'PackageBody'; }
    const nameTok = consume();
    const node = {
      type: packageType,
      name: nameTok.value,
      line: startLine || nameTok.line,
      subPrograms: [],
      variables: [],
    };
    while (upper() !== 'IS' && upper() !== 'AS' && upper() !== 'BEGIN' && peek().type !== TokenType.EOF) consume();
    if (upper() === 'IS' || upper() === 'AS') consume();
    while (peek().type !== TokenType.EOF) {
      if (upper() === 'PROCEDURE') {
        const subProc = parseProcedure(peek().line);
        if (subProc) node.subPrograms.push(subProc);
      } else if (upper() === 'FUNCTION') {
        const subFn = parseFunction(peek().line);
        if (subFn) node.subPrograms.push(subFn);
      } else if (upper() === 'END') {
        consume();
        break;
      } else {
        consume();
      }
    }
    return node;
  }

  // ── TYPE 파싱 ──────────────────────────────────────────
  function parseType(startLine) {
    consume(); // TYPE
    const nameTok = consume();
    const node = {
      type: 'TypeDef',
      name: nameTok.value,
      line: startLine || nameTok.line,
    };
    while (peek().value !== ';' && peek().type !== TokenType.EOF) consume();
    if (peek().value === ';') consume();
    return node;
  }

  // ── 파라미터 파싱 ( ... ) ─────────────────────────────
  function parseParams() {
    const params = [];
    if (peek().value !== '(') return params;
    consume(); // (
    let depth = 1;
    while (depth > 0 && peek().type !== TokenType.EOF) {
      if (peek().value === '(') { depth++; consume(); continue; }
      if (peek().value === ')') { depth--; if (depth === 0) { consume(); break; } consume(); continue; }
      const nameTok = consume();
      if (nameTok.type !== TokenType.IDENTIFIER) continue;
      const param = { name: nameTok.value, direction: 'IN', type: '' };
      if (upper() === 'IN') {
        consume();
        if (upper() === 'OUT') { consume(); param.direction = 'IN OUT'; }
        else param.direction = 'IN';
      } else if (upper() === 'OUT') {
        consume(); param.direction = 'OUT';
      }
      if (upper() === 'NOCOPY') consume();
      const typeTokens = [];
      while (![',' , ')', 'DEFAULT'].includes(peek().value) && upper() !== 'DEFAULT' && peek().value !== ':=' && peek().type !== TokenType.EOF) {
        if (peek().value === ')' || peek().value === ',') break;
        typeTokens.push(consume().value);
      }
      param.type = typeTokens.join('').trim();
      if (upper() === 'DEFAULT' || peek().value === ':=') {
        consume();
        while (peek().value !== ',' && peek().value !== ')' && peek().type !== TokenType.EOF) consume();
      }
      if (peek().value === ',') consume();
      params.push(param);
    }
    return params;
  }

  // ── 변수 선언 파싱 (BEGIN 전) ─────────────────────────
  function parseDeclarations() {
    const vars = [];
    while (upper() !== 'BEGIN' && peek().type !== TokenType.EOF) {
      if (upper() === 'CURSOR') {
        consume();
        const curName = consume();
        const cur = { name: curName.value, type: 'CURSOR', dataType: '', isConstant: false, defaultValue: '' };
        while (peek().value !== ';' && peek().type !== TokenType.EOF) consume();
        if (peek().value === ';') consume();
        vars.push(cur);
        continue;
      }
      if (upper() === 'PROCEDURE' || upper() === 'FUNCTION') break;
      if (peek().type !== TokenType.IDENTIFIER) { consume(); continue; }
      const nameTok = consume();
      if (upper() === 'EXCEPTION') {
        consume();
        if (peek().value === ';') consume();
        vars.push({ name: nameTok.value, type: 'EXCEPTION', dataType: 'EXCEPTION', isConstant: false, defaultValue: '' });
        continue;
      }
      const isConstant = upper() === 'CONSTANT';
      if (isConstant) consume();
      const typeTokens = [];
      while (peek().value !== ':=' && peek().value !== 'DEFAULT' && peek().value !== ';' && peek().type !== TokenType.EOF && upper() !== 'BEGIN') {
        if (upper() === 'DEFAULT') break;
        typeTokens.push(consume().value);
      }
      let defaultVal = '';
      if (peek().value === ':=' || upper() === 'DEFAULT') {
        consume();
        const defTokens = [];
        while (peek().value !== ';' && peek().type !== TokenType.EOF && upper() !== 'BEGIN') {
          defTokens.push(consume().value);
        }
        defaultVal = defTokens.join(' ').trim();
      }
      if (peek().value === ';') consume();
      if (nameTok.value && typeTokens.length > 0) {
        vars.push({
          name: nameTok.value,
          type: 'Variable',
          dataType: typeTokens.join('').replace(/\s+/g, ' ').trim(),
          isConstant,
          defaultValue: defaultVal,
          line: nameTok.line,
        });
      }
    }
    return vars;
  }

  // ── BEGIN...END 블록 파싱 ─────────────────────────────
  function parseBlock(parent) {
    if (upper() !== 'BEGIN') return [];
    consume(); // BEGIN

    const flow = parseStatements(parent, ['END']);

    // consume END [name] ;
    consumeEnd();

    return flow;
  }

  // ═══════════════════════════════════════════════════════
  // ── 핵심: 재귀적 문장 파서 ────────────────────────────
  // stopKeywords에 해당하는 키워드를 만나면 소비하지 않고 반환
  // ═══════════════════════════════════════════════════════
  function parseStatements(parent, stopKeywords) {
    const stmts = [];

    while (peek().type !== TokenType.EOF) {
      const kw = upper();

      // 정지 조건
      if (stopKeywords.includes(kw)) break;

      // ── IF ──
      if (kw === 'IF') {
        stmts.push(parseFullIf(parent));
        continue;
      }

      // ── FOR 루프 ──
      if (kw === 'FOR') {
        stmts.push(parseFullFor(parent));
        continue;
      }

      // ── WHILE 루프 ──
      if (kw === 'WHILE') {
        stmts.push(parseFullWhile(parent));
        continue;
      }

      // ── 단순 LOOP ──
      if (kw === 'LOOP') {
        stmts.push(parseFullSimpleLoop(parent));
        continue;
      }

      // ── CASE 문 ──
      if (kw === 'CASE') {
        stmts.push(parseFullCase(parent));
        continue;
      }

      // ── EXCEPTION 블록 ──
      if (kw === 'EXCEPTION') {
        stmts.push(parseExceptionBlock(parent));
        continue;
      }

      // ── 중첩 BEGIN...END ──
      if (kw === 'BEGIN') {
        consume();
        const body = parseStatements(parent, ['END']);
        consumeEnd();
        stmts.push({ type: 'BeginBlock', body });
        continue;
      }

      // ── 중첩 DECLARE...BEGIN...END ──
      if (kw === 'DECLARE') {
        consume();
        const declVars = parseDeclarations();
        if (upper() === 'BEGIN') {
          consume();
          const body = parseStatements(parent, ['END']);
          consumeEnd();
          stmts.push({ type: 'DeclareBlock', variables: declVars, body });
        }
        continue;
      }

      // ── DML ──
      if (peek().type === TokenType.DML) {
        const dml = parseDml(parent);
        if (dml) stmts.push(dml);
        continue;
      }

      // ── RETURN ──
      if (kw === 'RETURN') {
        consume();
        const retVal = [];
        while (peek().value !== ';' && peek().type !== TokenType.EOF) retVal.push(consume().value);
        if (peek().value === ';') consume();
        stmts.push({ type: 'Return', value: retVal.join(' ').trim() });
        continue;
      }

      // ── RAISE / RAISE_APPLICATION_ERROR ──
      if (kw === 'RAISE' || kw === 'RAISE_APPLICATION_ERROR') {
        consume();
        if (kw === 'RAISE_APPLICATION_ERROR') {
          if (peek().value === '(') {
            let d = 1; consume();
            while (d > 0 && peek().type !== TokenType.EOF) {
              if (peek().value === '(') d++;
              else if (peek().value === ')') d--;
              consume();
            }
          }
          if (peek().value === ';') consume();
          stmts.push({ type: 'Raise', exception: 'APPLICATION_ERROR' });
        } else {
          const excName = peek().type === TokenType.IDENTIFIER ? consume().value : '';
          if (peek().value === ';') consume();
          stmts.push({ type: 'Raise', exception: excName });
        }
        continue;
      }

      // ── EXECUTE IMMEDIATE ──
      if (kw === 'EXECUTE' && upper(1) === 'IMMEDIATE') {
        const line = peek().line;
        consume(); // EXECUTE
        consume(); // IMMEDIATE
        const stmtParts = [];
        while (upper() !== 'USING' && peek().value !== ';' && peek().type !== TokenType.EOF) {
          stmtParts.push(consume().value);
        }
        let usingVars = [];
        if (upper() === 'USING') {
          consume(); // USING
          while (peek().value !== ';' && peek().type !== TokenType.EOF) {
            usingVars.push(consume().value);
          }
        }
        if (peek().value === ';') consume();
        stmts.push({ type: 'ExecuteImmediate', statement: stmtParts.join(' ').trim(), using: usingVars.join(' ').trim(), line });
        continue;
      }

      // ── PIPE ROW ──
      if (kw === 'PIPE' && upper(1) === 'ROW') {
        const line = peek().line;
        consume(); // PIPE
        consume(); // ROW
        const rowParts = [];
        while (peek().value !== ';' && peek().type !== TokenType.EOF) {
          rowParts.push(consume().value);
        }
        if (peek().value === ';') consume();
        stmts.push({ type: 'PipeRow', row: rowParts.join(' ').trim(), line });
        continue;
      }

      // ── COMMIT / ROLLBACK / SAVEPOINT ──
      if (kw === 'COMMIT' || kw === 'ROLLBACK' || kw === 'SAVEPOINT') {
        const line = peek().line;
        let operation = consume().value.toUpperCase();
        let target = '';
        if (operation === 'ROLLBACK' && upper() === 'TO') {
           consume(); // TO
           operation = 'ROLLBACK TO';
           target = consume().value;
        } else if (operation === 'SAVEPOINT') {
           target = consume().value;
        }
        stmts.push({ type: 'Transaction', operation, target, line });
        if (peek().value === ';') consume();
        continue;
      }

      // ── EXIT ──
      if (kw === 'EXIT') {
        consume();
        let exitWhen = '';
        if (upper() === 'WHEN') {
          consume();
          const cond = [];
          while (peek().value !== ';' && peek().type !== TokenType.EOF) cond.push(consume().value);
          exitWhen = cond.join(' ').trim();
        }
        if (peek().value === ';') consume();
        stmts.push({ type: 'Exit', condition: exitWhen, line: peek().line });
        continue;
      }

      // ── 프로시저/함수 호출 ──
      if (peek().type === TokenType.IDENTIFIER) {
        const call = tryParseCall(parent);
        if (call) { stmts.push(call); continue; }
      }

      // skip
      consume();
    }

    return stmts;
  }

  // ── END [IF|LOOP|CASE] [name] ; 소비 ─────────────────
  function consumeEnd() {
    if (upper() === 'END') {
      consume();
      if (['IF', 'LOOP', 'CASE'].includes(upper())) consume();
      if (peek().type === TokenType.IDENTIFIER) consume();
      if (peek().value === ';') consume();
    }
  }

  // ── IF 전체 파싱 (body + ELSIF + ELSE) ────────────────
  function parseFullIf(parent) {
    const startLine = peek().line;
    consume(); // IF
    const node = { type: 'If', condition: '', body: [], branches: [], line: startLine };

    const cond = [];
    while (upper() !== 'THEN' && peek().type !== TokenType.EOF) cond.push(consume().value);
    node.condition = cond.join(' ').trim();
    if (upper() === 'THEN') consume();

    node.body = parseStatements(parent, ['ELSIF', 'ELSE', 'END']);

    while (upper() === 'ELSIF') {
      consume();
      const branch = { type: 'ElsIf', condition: '', body: [], line: peek().line };
      const bCond = [];
      while (upper() !== 'THEN' && peek().type !== TokenType.EOF) bCond.push(consume().value);
      branch.condition = bCond.join(' ').trim();
      if (upper() === 'THEN') consume();
      branch.body = parseStatements(parent, ['ELSIF', 'ELSE', 'END']);
      node.branches.push(branch);
    }

    if (upper() === 'ELSE') {
      consume();
      const elseBranch = { type: 'Else', body: [], line: peek().line };
      elseBranch.body = parseStatements(parent, ['END']);
      node.branches.push(elseBranch);
    }

    consumeEnd();
    return node;
  }

  // ── FOR 루프 전체 파싱 ────────────────────────────────
  function parseFullFor(parent) {
    const startLine = peek().line;
    consume(); // FOR
    const variable = consume().value;
    if (upper() === 'IN') consume();
    const range = [];
    while (upper() !== 'LOOP' && peek().type !== TokenType.EOF) range.push(consume().value);
    if (upper() === 'LOOP') consume();

    const node = {
      type: 'Loop', subType: 'FOR', variable,
      range: range.join(' ').trim(),
      body: [], line: startLine,
    };
    node.body = parseStatements(parent, ['END']);
    consumeEnd();
    return node;
  }

  // ── WHILE 루프 전체 파싱 ──────────────────────────────
  function parseFullWhile(parent) {
    const startLine = peek().line;
    consume(); // WHILE
    const cond = [];
    while (upper() !== 'LOOP' && peek().type !== TokenType.EOF) cond.push(consume().value);
    if (upper() === 'LOOP') consume();

    const node = {
      type: 'Loop', subType: 'WHILE',
      condition: cond.join(' ').trim(),
      body: [], line: startLine,
    };
    node.body = parseStatements(parent, ['END']);
    consumeEnd();
    return node;
  }

  // ── 단순 LOOP 전체 파싱 ───────────────────────────────
  function parseFullSimpleLoop(parent) {
    const startLine = peek().line;
    consume(); // LOOP

    const node = {
      type: 'Loop', subType: 'LOOP',
      body: [], line: startLine,
    };
    node.body = parseStatements(parent, ['END']);
    consumeEnd();
    return node;
  }

  // ── CASE 문 전체 파싱 ─────────────────────────────────
  function parseFullCase(parent) {
    const startLine = peek().line;
    consume(); // CASE
    const node = { type: 'Case', expression: '', whenClauses: [], elseBody: [], line: startLine };

    // Simple CASE: CASE expr WHEN val THEN ...
    if (upper() !== 'WHEN') {
      const expr = [];
      while (upper() !== 'WHEN' && peek().type !== TokenType.EOF) expr.push(consume().value);
      node.expression = expr.join(' ').trim();
    }

    while (upper() === 'WHEN') {
      consume();
      const condition = [];
      while (upper() !== 'THEN' && peek().type !== TokenType.EOF) condition.push(consume().value);
      if (upper() === 'THEN') consume();
      const body = parseStatements(parent, ['WHEN', 'ELSE', 'END']);
      node.whenClauses.push({ condition: condition.join(' ').trim(), body });
    }

    if (upper() === 'ELSE') {
      consume();
      node.elseBody = parseStatements(parent, ['END']);
    }

    consumeEnd();
    return node;
  }

  // ── EXCEPTION 블록 파싱 ───────────────────────────────
  function parseExceptionBlock(parent) {
    consume(); // EXCEPTION
    const excBlock = { type: 'ExceptionBlock', handlers: [] };

    while (upper() === 'WHEN' && peek().type !== TokenType.EOF) {
      consume(); // WHEN
      const exceptName = [];
      while (upper() !== 'THEN' && peek().type !== TokenType.EOF) exceptName.push(consume().value);
      if (upper() === 'THEN') consume();

      const exceptionName = exceptName.join(' ').replace(/\s+OR\s+/g, ' OR ').trim();
      if (parent) parent.exceptions.push(exceptionName);

      const handler = {
        exception: exceptionName,
        body: parseStatements(parent, ['WHEN', 'END']),
      };
      excBlock.handlers.push(handler);
    }

    return excBlock;
  }

  // ── DML 파싱 ──────────────────────────────────────────
  function parseDml(parent) {
    const dmlType = consume().value.toUpperCase();
    const node = { type: 'DML', operation: dmlType, tables: [], line: peek().line };
    const tableWords = [];

    if (dmlType === 'SELECT') {
      let selectStar = false;
      // 컬럼 목록 중 * 감지
      const beforeFrom = [];
      while (upper() !== 'FROM' && peek().value !== ';' && peek().type !== TokenType.EOF) {
        beforeFrom.push(peek().value);
        consume();
      }
      if (beforeFrom.some(v => v === '*')) selectStar = true;
      node.hasStar = selectStar;

      if (upper() === 'FROM') {
        consume();
        collectTableNames(tableWords);
      }
      // JOIN 테이블 수집
      while (['JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER'].includes(upper())) {
        // skip JOIN modifiers
        while (['INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER', 'JOIN'].includes(upper())) consume();
        if (peek().type === TokenType.IDENTIFIER) tableWords.push(consume().value);
        // skip alias
        if (peek().type === TokenType.IDENTIFIER && !['ON', 'WHERE', 'GROUP', 'ORDER', 'HAVING', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'FULL', 'CROSS'].includes(upper())) consume();
        // skip ON condition
        if (upper() === 'ON') {
          consume();
          while (peek().type !== TokenType.EOF && !['JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'WHERE', 'GROUP', 'ORDER', 'HAVING'].includes(upper()) && peek().value !== ';' && upper() !== 'END') {
            consume();
          }
        }
      }
    } else if (dmlType === 'INSERT') {
      if (upper() === 'INTO') consume();
      if (peek().type === TokenType.IDENTIFIER) tableWords.push(consume().value);
    } else if (dmlType === 'UPDATE') {
      if (peek().type === TokenType.IDENTIFIER) tableWords.push(consume().value);
    } else if (dmlType === 'DELETE') {
      if (upper() === 'FROM') consume();
      if (peek().type === TokenType.IDENTIFIER) tableWords.push(consume().value);
    } else if (dmlType === 'MERGE') {
      if (upper() === 'INTO') consume();
      if (peek().type === TokenType.IDENTIFIER) tableWords.push(consume().value);
    }

    node.tables = tableWords.map(t => t.toUpperCase());
    // skip to ;
    while (peek().value !== ';' && peek().type !== TokenType.EOF) consume();
    if (peek().value === ';') consume();

    if (parent && node.tables.length > 0) {
      parent.dmlOps.push({ operation: dmlType, tables: node.tables });
    }
    return node;
  }

  // ── FROM 절 테이블명 수집 ─────────────────────────────
  function collectTableNames(tableWords) {
    while (peek().type !== TokenType.EOF) {
      if (peek().type === TokenType.IDENTIFIER) {
        tableWords.push(consume().value);
        // skip alias
        if (peek().type === TokenType.IDENTIFIER && !['WHERE', 'GROUP', 'ORDER', 'HAVING', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'FULL', 'CROSS', 'ON', 'UNION', 'INTERSECT', 'MINUS'].includes(upper())) {
          consume();
        }
      } else if (peek().value === ',') {
        consume();
      } else {
        break;
      }
    }
  }

  // ── 프로시저/함수 호출 감지 ───────────────────────────
  function tryParseCall(parent) {
    const nameTok = peek();
    const next = peek(1);
    if (next.value === '.' || next.value === '(') {
      const callParts = [consume().value];
      if (peek().value === '.') { consume(); callParts.push(consume().value); }
      const fullName = callParts.join('.');
      if (peek().value === '(') {
        let depth = 1;
        consume();
        while (depth > 0 && peek().type !== TokenType.EOF) {
          if (peek().value === '(') depth++;
          else if (peek().value === ')') depth--;
          consume();
        }
      }
      if (peek().value === ';') consume();
      if (parent) parent.calls.push({ name: fullName, line: nameTok.line });
      return { type: 'Call', name: fullName, line: nameTok.line };
    }
    return null;
  }

  // ── 키워드까지 값 수집 ────────────────────────────────
  function collectUntil(stopKeywords) {
    const parts = [];
    while (!stopKeywords.includes(upper()) && peek().type !== TokenType.EOF) {
      parts.push(consume().value);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }
}
