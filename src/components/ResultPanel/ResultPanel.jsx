import React, { useState } from 'react';
import { StructureTab } from './StructureTab.jsx';
import { DependencyTab } from './DependencyTab.jsx';
import { FlowTab } from './FlowTab.jsx';
import { ReportTab } from './ReportTab.jsx';
import { BarChart3, GitFork, GitBranch, FileText } from 'lucide-react';

const TABS = [
  { id: 'structure', label: '구조 요약', icon: BarChart3 },
  { id: 'dependency', label: '의존성 맵', icon: GitFork },
  { id: 'flow', label: '흐름도', icon: GitBranch },
  { id: 'report', label: '해석 리포트', icon: FileText },
];

export function ResultPanel({ result, isAnalyzing, onLineClick }) {
  const [activeTab, setActiveTab] = useState('structure');

  if (isAnalyzing) {
    return (
      <div className="result-panel result-panel--loading">
        <div className="loading-spinner">
          <div className="spinner-ring" />
          <span>분석 중...</span>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="result-panel result-panel--empty">
        <div className="empty-hero">
          <div className="empty-hero__icon">🔍</div>
          <h2 className="empty-hero__title">PL/SQL 코드를 입력하고<br />분석을 실행하세요</h2>
          <p className="empty-hero__desc">
            좌측 에디터에 Oracle PL/SQL 코드를 붙여넣거나<br />
            샘플 코드를 불러온 후 <strong>분석 실행</strong> 버튼을 클릭하세요.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="result-panel">
      <div className="tab-bar">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="tab-panel">
        {activeTab === 'structure' && <StructureTab result={result} onLineClick={onLineClick} />}
        {activeTab === 'dependency' && <DependencyTab result={result} />}
        {activeTab === 'flow' && <FlowTab result={result} onLineClick={onLineClick} />}
        {activeTab === 'report' && <ReportTab result={result} onLineClick={onLineClick} />}
      </div>
    </div>
  );
}
