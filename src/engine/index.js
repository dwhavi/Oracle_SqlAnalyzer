/**
 * 분석 엔진 진입점
 * analyze(code) → AnalysisResult
 */

import { tokenize } from './lexer.js';
import { parse } from './parser.js';
import { analyze } from './analyzer.js';
import { buildFlowTree } from './flowBuilder.js';

/**
 * @param {string} code - PL/SQL 소스 코드
 * @returns {Object} 전체 분석 결과
 */
export function analyzeCode(code) {
  if (!code || !code.trim()) {
    return { error: '분석할 코드가 없습니다.', objects: [], summary: {} };
  }

  try {
    const tokens = tokenize(code);
    const ast = parse(tokens);
    const result = analyze(ast, code);

    // 각 오브젝트에 흐름 트리 추가
    result.objects = result.objects.map(obj => ({
      ...obj,
      flowTree: buildFlowTree(obj),
    }));

    return result;
  } catch (err) {
    return {
      error: `분석 중 오류 발생: ${err.message}`,
      objects: [],
      summary: {},
    };
  }
}
