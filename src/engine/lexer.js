/**
 * PL/SQL Lexer — 어휘 분석기
 * 소스 코드를 토큰(Token) 단위로 분리
 */

export const TokenType = {
  KEYWORD: 'KEYWORD',
  IDENTIFIER: 'IDENTIFIER',
  LITERAL_STRING: 'LITERAL_STRING',
  LITERAL_NUMBER: 'LITERAL_NUMBER',
  OPERATOR: 'OPERATOR',
  DML: 'DML',
  COMMENT_LINE: 'COMMENT_LINE',
  COMMENT_BLOCK: 'COMMENT_BLOCK',
  PUNCTUATION: 'PUNCTUATION',
  WHITESPACE: 'WHITESPACE',
  EOF: 'EOF',
};

const KEYWORDS = new Set([
  'CREATE', 'OR', 'REPLACE', 'PROCEDURE', 'FUNCTION', 'TRIGGER', 'PACKAGE', 'BODY',
  'BEGIN', 'END', 'DECLARE', 'IS', 'AS', 'RETURN', 'RETURNS',
  'IF', 'THEN', 'ELSIF', 'ELSE', 'END IF',
  'CASE', 'WHEN', 'END CASE',
  'LOOP', 'END LOOP', 'WHILE', 'FOR', 'IN', 'REVERSE', 'EXIT',
  'EXCEPTION', 'RAISE', 'RAISE_APPLICATION_ERROR',
  'CURSOR', 'OPEN', 'FETCH', 'CLOSE', 'FOUND', 'NOTFOUND', 'ISOPEN',
  'TYPE', 'RECORD', 'TABLE', 'VARRAY', 'INDEX', 'BY',
  'NULL', 'TRUE', 'FALSE',
  'CONSTANT', 'NOT', 'AND', 'OR', 'LIKE', 'BETWEEN', 'EXISTS',
  'BULK', 'COLLECT', 'FORALL', 'LIMIT',
  'COMMIT', 'ROLLBACK', 'SAVEPOINT',
  'PRAGMA', 'AUTONOMOUS_TRANSACTION', 'EXCEPTION_INIT',
  'OTHERS', 'NO_DATA_FOUND', 'TOO_MANY_ROWS', 'DUP_VAL_ON_INDEX',
  'INTO', 'FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'JOIN',
  'INNER', 'OUTER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'ON',
  'UNION', 'INTERSECT', 'MINUS', 'DISTINCT', 'ALL', 'ANY',
  'ROWTYPE', 'COUNT', 'FIRST', 'LAST', 'NEXT', 'PRIOR',
  'VARCHAR2', 'NUMBER', 'DATE', 'BOOLEAN', 'INTEGER', 'CHAR', 'CLOB', 'BLOB',
  'PLS_INTEGER', 'BINARY_INTEGER', 'LONG', 'RAW', 'ROWID',
  'SYS_REFCURSOR', 'REFCURSOR',
  'EXECUTE', 'IMMEDIATE', 'USING',
  'PIPE', 'ROW', 'PIPELINED',
  'PARALLEL_ENABLE', 'DETERMINISTIC',
  'OUT', 'NOCOPY', 'DEFAULT',
]);

const DML_KEYWORDS = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'TRUNCATE']);

/**
 * @param {string} src - PL/SQL 소스 코드
 * @returns {Array<{type: string, value: string, line: number, col: number}>}
 */
export function tokenize(src) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;

  function addTok(type, value) {
    tokens.push({ type, value, line, col });
    const nl = (value.match(/\n/g) || []).length;
    if (nl > 0) {
      line += nl;
      col = value.length - value.lastIndexOf('\n');
    } else {
      col += value.length;
    }
  }

  while (i < src.length) {
    // Block comment
    if (src[i] === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const raw = end === -1 ? src.slice(i) : src.slice(i, end + 2);
      addTok(TokenType.COMMENT_BLOCK, raw);
      i += raw.length;
      continue;
    }
    // Line comment
    if (src[i] === '-' && src[i + 1] === '-') {
      let j = i + 2;
      while (j < src.length && src[j] !== '\n') j++;
      addTok(TokenType.COMMENT_LINE, src.slice(i, j));
      i = j;
      continue;
    }
    // String literal
    if (src[i] === "'") {
      let j = i + 1;
      while (j < src.length) {
        if (src[j] === "'" && src[j + 1] === "'") { j += 2; continue; }
        if (src[j] === "'") { j++; break; }
        j++;
      }
      addTok(TokenType.LITERAL_STRING, src.slice(i, j));
      i = j;
      continue;
    }
    // Whitespace
    if (/\s/.test(src[i])) {
      let j = i + 1;
      while (j < src.length && /\s/.test(src[j])) j++;
      addTok(TokenType.WHITESPACE, src.slice(i, j));
      i = j;
      continue;
    }
    // Number literal
    if (/[0-9]/.test(src[i]) || (src[i] === '.' && /[0-9]/.test(src[i + 1]))) {
      let j = i + 1;
      while (j < src.length && /[0-9._eE+\-]/.test(src[j])) j++;
      addTok(TokenType.LITERAL_NUMBER, src.slice(i, j));
      i = j;
      continue;
    }
    // Identifier or keyword
    if (/[a-zA-Z_$#]/.test(src[i])) {
      let j = i + 1;
      while (j < src.length && /[a-zA-Z0-9_$#]/.test(src[j])) j++;
      const word = src.slice(i, j).toUpperCase();
      if (DML_KEYWORDS.has(word)) {
        addTok(TokenType.DML, src.slice(i, j));
      } else if (KEYWORDS.has(word)) {
        addTok(TokenType.KEYWORD, src.slice(i, j));
      } else {
        addTok(TokenType.IDENTIFIER, src.slice(i, j));
      }
      i = j;
      continue;
    }
    // Operators
    const twoChar = src.slice(i, i + 2);
    if ([':=', '<>', '>=', '<=', '!=', '||', '..', '=>'].includes(twoChar)) {
      addTok(TokenType.OPERATOR, twoChar);
      i += 2;
      continue;
    }
    if ('=<>+*/-|^'.includes(src[i])) {
      addTok(TokenType.OPERATOR, src[i]);
      i++;
      continue;
    }
    // Punctuation
    if ('(),;.%@"'.includes(src[i])) {
      addTok(TokenType.PUNCTUATION, src[i]);
      i++;
      continue;
    }
    // Unknown — skip
    addTok(TokenType.PUNCTUATION, src[i]);
    i++;
  }

  tokens.push({ type: TokenType.EOF, value: '', line, col });
  return tokens;
}

/** 공백·주석을 제외한 의미있는 토큰만 반환 */
export function significantTokens(tokens) {
  return tokens.filter(t =>
    t.type !== TokenType.WHITESPACE &&
    t.type !== TokenType.COMMENT_LINE &&
    t.type !== TokenType.COMMENT_BLOCK
  );
}
