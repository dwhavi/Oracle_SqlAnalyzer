/**
 * useAnalyzer — 분석 실행 React Hook
 */

import { useState, useCallback } from 'react';
import { analyzeCode } from '../engine/index.js';

export function useAnalyzer() {
  const [result, setResult] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback((code) => {
    setIsAnalyzing(true);
    setError(null);
    // setTimeout으로 UI 업데이트 먼저 하고 분석
    setTimeout(() => {
      try {
        const res = analyzeCode(code);
        if (res.error) {
          setError(res.error);
          setResult(null);
        } else {
          setResult(res);
        }
      } catch (err) {
        setError(err.message);
        setResult(null);
      } finally {
        setIsAnalyzing(false);
      }
    }, 50);
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return { result, isAnalyzing, error, run, reset };
}
