import React, { useState, useRef } from 'react';
import { Header } from './components/Header/Header.jsx';
import { CodeEditor } from './components/Editor/CodeEditor.jsx';
import { ResultPanel } from './components/ResultPanel/ResultPanel.jsx';
import { useAnalyzer } from './hooks/useAnalyzer.js';
import { SAMPLE_CODE } from './utils/sampleCode.js';
import { exportToPdf } from './utils/exportPdf.js';
import { exportToHtml } from './utils/exportHtml.js';
import { PlayCircle, Trash2 } from 'lucide-react';

export default function App() {
  const [code, setCode] = useState('');
  const [activeLine, setActiveLine] = useState(null);
  const { result, isAnalyzing, error, run, reset } = useAnalyzer();
  const fileInputRef = useRef(null);

  function handleLoadSample() {
    setCode(SAMPLE_CODE);
    setActiveLine(null);
    reset();
  }

  function handleOpenFile() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCode(ev.target.result);
      setActiveLine(null);
      reset();
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = ''; // reset
  }

  function handleAnalyze() {
    if (code.trim()) {
      setActiveLine(null);
      run(code);
    }
  }

  function handleClear() {
    setCode('');
    setActiveLine(null);
    reset();
  }

  function handleLineClick(line) {
    setActiveLine(line);
  }

  function handleExportPdf() {
    exportToPdf('report-export-area', 'plsql-analysis-report.pdf');
  }

  function handleExportHtml() {
    exportToHtml('report-export-area', 'plsql-analysis-report.html');
  }

  const statusDot = isAnalyzing ? 'busy' : error ? 'error' : result ? 'ready' : '';
  const statusText = isAnalyzing ? '분석 중...' : error ? `오류: ${error}` : result
    ? `분석 완료 — ${result.objects.length}개 오브젝트 발견`
    : code.trim() ? '분석 준비됨' : '코드를 입력하세요';

  return (
    <div className="app">
      {/* 숨겨진 파일 입력 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".sql,.pls,.pkb,.pks,.pkg,.plsql,.txt"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <Header
        onLoadSample={handleLoadSample}
        onOpenFile={handleOpenFile}
        onExportPdf={handleExportPdf}
        onExportHtml={handleExportHtml}
        hasResult={!!result}
      />

      <div className="app__main">
        {/* 에디터 패널 */}
        <div className="app__editor-pane">
          <CodeEditor value={code} onChange={setCode} result={result} activeLine={activeLine} />
        </div>

        {/* 결과 패널 */}
        <div className="app__result-pane">
          <ResultPanel result={result} isAnalyzing={isAnalyzing} onLineClick={handleLineClick} />
        </div>
      </div>

      {/* 푸터 */}
      <footer className="app__footer">
        <div className="status-bar">
          {statusDot && <span className={`status-dot status-dot--${statusDot}`} />}
          <span>{statusText}</span>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {code.trim() && (
            <button className="btn btn--danger" onClick={handleClear} title="에디터 초기화">
              <Trash2 size={14} />
              <span>초기화</span>
            </button>
          )}
          <button
            id="btn-analyze"
            className="btn btn--analyze"
            onClick={handleAnalyze}
            disabled={isAnalyzing || !code.trim()}
          >
            <PlayCircle size={16} />
            <span>{isAnalyzing ? '분석 중...' : '분석 실행'}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
