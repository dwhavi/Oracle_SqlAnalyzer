import React from 'react';
import { FileCode, FlaskConical, Download, FileDown, ShieldCheck } from 'lucide-react';

export function Header({ onLoadSample, onOpenFile, onExportPdf, onExportHtml, hasResult }) {
  return (
    <header className="header">
      <div className="header__brand">
        <div className="header__logo">
          <FileCode size={22} />
        </div>
        <div className="header__title-group">
          <h1 className="header__title">Oracle PL/SQL Analyzer</h1>
          <span className="header__subtitle">로컬 오프라인 분석기 — 코드가 외부로 전송되지 않습니다</span>
        </div>
      </div>

      <div className="header__actions">
        <a href="./anonymizer.html" className="btn btn--ghost" title="익명화 도구 열기" style={{ textDecoration:'none', color:'#22c55e', borderColor:'#22c55e44' }}>
          <ShieldCheck size={16} />
          <span>익명화 도구</span>
        </a>
        <div style={{ width:1, height:20, background:'var(--border-subtle)' }} />
        <button className="btn btn--ghost" onClick={onOpenFile} title="SQL 파일 열기">
          <FileCode size={16} />
          <span>파일 열기</span>
        </button>
        <button className="btn btn--secondary" onClick={onLoadSample} title="내장 샘플 코드 로드">
          <FlaskConical size={16} />
          <span>샘플 코드</span>
        </button>
        {hasResult && (
          <>
            <button className="btn btn--ghost" onClick={onExportHtml} title="HTML로 저장">
              <FileDown size={16} />
              <span>HTML</span>
            </button>
            <button className="btn btn--accent" onClick={onExportPdf} title="PDF로 저장">
              <Download size={16} />
              <span>PDF 저장</span>
            </button>
          </>
        )}
      </div>
    </header>
  );
}
