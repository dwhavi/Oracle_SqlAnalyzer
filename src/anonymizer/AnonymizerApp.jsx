import React, { useState, useCallback, useRef } from 'react';
import { extractNames, generateMapping, anonymize, restore } from './engine.js';
import {
  ShieldCheck, RefreshCw, Download, Upload, RotateCcw,
  Copy, FileCode, ArrowRight, ArrowLeft, Sparkles, Trash2
} from 'lucide-react';

const CATEGORY_LABELS = {
  TABLE: '테이블', PROCEDURE: '프로시저', FUNCTION: '함수',
  TRIGGER: '트리거', PACKAGE: '패키지', SEQUENCE: '시퀀스',
  CURSOR: '커서', TYPE: '타입', COLUMN: '컬럼', VARIABLE: '변수',
};
const CATEGORY_COLORS = {
  TABLE: '#4a9eff', PROCEDURE: '#8b5cf6', FUNCTION: '#22d3ee',
  TRIGGER: '#f59e0b', PACKAGE: '#ec4899', SEQUENCE: '#10b981',
  CURSOR: '#fb923c', TYPE: '#a78bfa', COLUMN: '#6ee7b7', VARIABLE: '#94a3b8',
};

export function AnonymizerApp() {
  const [originalCode, setOriginalCode] = useState('');
  const [mapping, setMapping] = useState([]);
  const [anonymizedCode, setAnonCode] = useState('');
  const [aiReturnedCode, setAiCode] = useState('');
  const [restoredCode, setRestoredCode] = useState('');
  const [step, setStep] = useState(1); // 1: 입력→익명화, 2: AI→복원
  const [filterCat, setFilterCat] = useState('ALL');
  const [copied, setCopied] = useState('');
  const fileInputRef = useRef(null);
  const mapInputRef = useRef(null);

  // ── 1단계: 익명화 ─────────────────────────────────────
  const handleAnonymize = useCallback(() => {
    if (!originalCode.trim()) return;
    const names = extractNames(originalCode);
    const map = generateMapping(names);
    setMapping(map);
    const result = anonymize(originalCode, map);
    setAnonCode(result);
    setStep(1);
  }, [originalCode]);

  // ── 2단계: 복원 ───────────────────────────────────────
  const handleRestore = useCallback(() => {
    if (!aiReturnedCode.trim() || mapping.length === 0) return;
    const result = restore(aiReturnedCode, mapping);
    setRestoredCode(result);
  }, [aiReturnedCode, mapping]);

  // ── 매핑 alias 수동 편집 ──────────────────────────────
  const updateAlias = useCallback((id, newAlias) => {
    setMapping(prev => prev.map(m => m.id === id ? { ...m, alias: newAlias } : m));
  }, []);

  const toggleEnabled = useCallback((id) => {
    setMapping(prev => prev.map(m => m.id === id ? { ...m, enabled: !m.enabled } : m));
  }, []);

  // ── 매핑 JSON 저장 ────────────────────────────────────
  const handleSaveMapping = useCallback(() => {
    const json = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), mapping }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `plsql-mapping-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [mapping]);

  // ── 매핑 JSON 로드 ────────────────────────────────────
  const handleLoadMapping = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (data.mapping) {
          setMapping(data.mapping);
          alert(`매핑 로드 완료: ${data.mapping.length}개 항목`);
        }
      } catch { alert('유효하지 않은 매핑 파일입니다.'); }
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  }, []);

  // ── 파일 열기 ─────────────────────────────────────────
  const handleOpenFile = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setOriginalCode(ev.target.result); };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  }, []);

  // ── 클립보드 복사 ─────────────────────────────────────
  const copy = useCallback((text, key) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(''), 2000);
    });
  }, []);

  // ── 다운로드 ──────────────────────────────────────────
  const downloadText = (text, filename) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  const categories = ['ALL', ...Object.keys(CATEGORY_LABELS)];
  const filteredMapping = filterCat === 'ALL'
    ? mapping
    : mapping.filter(m => m.category === filterCat);

  const catCounts = mapping.reduce((acc, m) => {
    acc[m.category] = (acc[m.category] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="anon-app">
      {/* ── 헤더 ── */}
      <header className="anon-header">
        <div className="anon-header__brand">
          <div className="anon-header__logo"><ShieldCheck size={20} /></div>
          <div>
            <h1 className="anon-header__title">PL/SQL Anonymizer</h1>
            <span className="anon-header__sub">테이블·프로시저·컬럼·변수명 익명화 → AI 분석 → 원본 복원</span>
          </div>
        </div>
        <div className="anon-header__nav">
          <a href="./index.html" className="btn btn--ghost" style={{ fontSize: 13 }}>
            <FileCode size={14} /> PL/SQL 분석기
          </a>
        </div>
      </header>

      {/* ── Step 탭 ── */}
      <div className="anon-steps">
        <button className={`anon-step ${step === 1 ? 'anon-step--active' : ''}`} onClick={() => setStep(1)}>
          <span className="anon-step__num">1</span>
          <span>원본 입력 → 익명화</span>
        </button>
        <div className="anon-step__arrow">→</div>
        <button className={`anon-step ${step === 2 ? 'anon-step--active' : ''}`} onClick={() => setStep(2)}>
          <span className="anon-step__num">2</span>
          <span>AI 반환 → 복원</span>
        </button>
      </div>

      {/* ── 메인 콘텐츠 ── */}
      {step === 1 ? (
        <div className="anon-main">
          {/* 왼쪽: 원본 입력 */}
          <div className="anon-pane">
            <div className="anon-pane__header">
              <span className="anon-pane__title">📝 원본 PL/SQL</span>
              <div className="anon-pane__actions">
                <input ref={fileInputRef} type="file" accept=".sql,.pls,.txt" style={{ display:'none' }} onChange={handleOpenFile} />
                <button className="btn btn--ghost btn--sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={13} /> 파일 열기
                </button>
                <button className="btn btn--danger btn--sm" onClick={() => { setOriginalCode(''); setMapping([]); setAnonCode(''); }}>
                  <Trash2 size={13} /> 초기화
                </button>
              </div>
            </div>
            <textarea
              className="anon-textarea"
              placeholder="Oracle PL/SQL 코드를 붙여넣으세요..."
              value={originalCode}
              onChange={e => setOriginalCode(e.target.value)}
              spellCheck={false}
            />
            <div className="anon-pane__footer">
              <span className="anon-stat">{originalCode.split('\n').length} 라인</span>
              <button className="btn btn--analyze" onClick={handleAnonymize} disabled={!originalCode.trim()}>
                <Sparkles size={15} /> 익명화 실행
              </button>
            </div>
          </div>

          {/* 중앙: 매핑 테이블 */}
          <div className="anon-mapping-pane">
            <div className="anon-pane__header">
              <span className="anon-pane__title">🔑 식별자 매핑</span>
              <div className="anon-pane__actions">
                <input ref={mapInputRef} type="file" accept=".json" style={{ display:'none' }} onChange={handleLoadMapping} />
                <button className="btn btn--ghost btn--sm" onClick={() => mapInputRef.current?.click()} disabled={mapping.length === 0} title="매핑 JSON 불러오기">
                  <Upload size={13} /> 로드
                </button>
                <button className="btn btn--ghost btn--sm" onClick={handleSaveMapping} disabled={mapping.length === 0} title="매핑 JSON 저장">
                  <Download size={13} /> 저장
                </button>
              </div>
            </div>

            {mapping.length === 0 ? (
              <div className="anon-empty">익명화 실행 후 식별자 목록이 표시됩니다</div>
            ) : (
              <>
                {/* 카테고리 필터 */}
                <div className="cat-filter">
                  {categories.map(cat => (
                    <button
                      key={cat}
                      className={`cat-btn ${filterCat === cat ? 'cat-btn--active' : ''}`}
                      style={filterCat === cat && cat !== 'ALL' ? { borderColor: CATEGORY_COLORS[cat], color: CATEGORY_COLORS[cat] } : {}}
                      onClick={() => setFilterCat(cat)}
                    >
                      {cat === 'ALL' ? `전체 (${mapping.length})` : `${CATEGORY_LABELS[cat]} (${catCounts[cat] || 0})`}
                    </button>
                  ))}
                </div>

                <div className="mapping-table-wrap">
                  <table className="mapping-table">
                    <thead>
                      <tr>
                        <th style={{ width: 32 }}>✓</th>
                        <th>구분</th>
                        <th>원본 이름</th>
                        <th>→</th>
                        <th>가명 (편집 가능)</th>
                        <th style={{ width: 40 }}>횟수</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMapping.map(m => (
                        <tr key={m.id} className={!m.enabled ? 'mapping-row--disabled' : ''}>
                          <td>
                            <input type="checkbox" checked={m.enabled} onChange={() => toggleEnabled(m.id)} />
                          </td>
                          <td>
                            <span className="cat-chip" style={{ color: CATEGORY_COLORS[m.category], borderColor: CATEGORY_COLORS[m.category] + '44' }}>
                              {CATEGORY_LABELS[m.category]}
                            </span>
                          </td>
                          <td className="mapping-original">{m.original}</td>
                          <td style={{ color: 'var(--text-muted)', textAlign:'center' }}>→</td>
                          <td>
                            <input
                              className="alias-input"
                              value={m.alias}
                              onChange={e => updateAlias(m.id, e.target.value.toUpperCase())}
                            />
                          </td>
                          <td style={{ textAlign:'center', color:'var(--text-muted)', fontSize:12 }}>{m.occurrences}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* 오른쪽: 익명화 결과 */}
          <div className="anon-pane">
            <div className="anon-pane__header">
              <span className="anon-pane__title">🎭 익명화된 PL/SQL</span>
              <div className="anon-pane__actions">
                <button className="btn btn--ghost btn--sm" onClick={() => copy(anonymizedCode, 'anon')} disabled={!anonymizedCode}>
                  <Copy size={13} /> {copied === 'anon' ? '복사됨!' : '복사'}
                </button>
                <button className="btn btn--ghost btn--sm" onClick={() => downloadText(anonymizedCode, 'anonymized.sql')} disabled={!anonymizedCode}>
                  <Download size={13} /> 저장
                </button>
              </div>
            </div>
            <textarea
              className="anon-textarea anon-textarea--result"
              readOnly
              value={anonymizedCode}
              placeholder="익명화 결과가 여기에 표시됩니다..."
              spellCheck={false}
            />
            {anonymizedCode && (
              <div className="anon-pane__footer">
                <span className="anon-stat">{anonymizedCode.split('\n').length} 라인</span>
                <button className="btn btn--secondary btn--sm" onClick={() => setStep(2)}>
                  AI 분석 완료 후 → 복원 단계로 <ArrowRight size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── Step 2: AI 반환 코드 → 복원 ── */
        <div className="anon-main">
          <div className="anon-pane">
            <div className="anon-pane__header">
              <span className="anon-pane__title">🤖 AI 반환 PL/SQL (익명 상태)</span>
            </div>
            <textarea
              className="anon-textarea"
              placeholder="AI(ChatGPT, Claude 등)가 수정해서 돌려준 익명화된 코드를 붙여넣으세요..."
              value={aiReturnedCode}
              onChange={e => setAiCode(e.target.value)}
              spellCheck={false}
            />
            <div className="anon-pane__footer">
              <button className="btn btn--ghost btn--sm" onClick={() => setStep(1)}>
                <ArrowLeft size={13} /> 이전 단계
              </button>
              <button className="btn btn--analyze" onClick={handleRestore} disabled={!aiReturnedCode.trim() || mapping.length === 0}>
                <RotateCcw size={15} /> 원본 이름 복원
              </button>
            </div>
          </div>

          {/* 매핑 요약 */}
          <div className="anon-mapping-pane anon-mapping-pane--summary">
            <div className="anon-pane__header">
              <span className="anon-pane__title">🔑 적용 중인 매핑</span>
              <span className="anon-stat">{mapping.filter(m=>m.enabled).length}개 활성</span>
            </div>
            <div className="mapping-summary">
              {Object.entries(CATEGORY_LABELS).map(([cat, label]) => {
                const items = mapping.filter(m => m.category === cat && m.enabled);
                if (items.length === 0) return null;
                return (
                  <div key={cat} className="summary-cat">
                    <div className="summary-cat__header" style={{ color: CATEGORY_COLORS[cat] }}>
                      {label} ({items.length})
                    </div>
                    {items.slice(0, 5).map(m => (
                      <div key={m.id} className="summary-row">
                        <span className="summary-alias">{m.alias}</span>
                        <span className="summary-arrow">→</span>
                        <span className="summary-original">{m.original}</span>
                      </div>
                    ))}
                    {items.length > 5 && (
                      <div className="summary-more">+{items.length - 5}개 더...</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 복원 결과 */}
          <div className="anon-pane">
            <div className="anon-pane__header">
              <span className="anon-pane__title">✅ 복원된 PL/SQL</span>
              <div className="anon-pane__actions">
                <button className="btn btn--ghost btn--sm" onClick={() => copy(restoredCode, 'restored')} disabled={!restoredCode}>
                  <Copy size={13} /> {copied === 'restored' ? '복사됨!' : '복사'}
                </button>
                <button className="btn btn--ghost btn--sm" onClick={() => downloadText(restoredCode, 'restored.sql')} disabled={!restoredCode}>
                  <Download size={13} /> 저장
                </button>
              </div>
            </div>
            <textarea
              className="anon-textarea anon-textarea--result"
              readOnly
              value={restoredCode}
              placeholder="복원된 원본 이름의 PL/SQL이 여기에 표시됩니다..."
              spellCheck={false}
            />
          </div>
        </div>
      )}
    </div>
  );
}
