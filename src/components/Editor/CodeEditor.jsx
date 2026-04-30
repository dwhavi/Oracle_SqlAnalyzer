import React, { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, StateField, StateEffect } from '@codemirror/state';
import { Decoration } from '@codemirror/view';
import { sql, PLSQL } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';

// Effects for dispatching marker updates and active line jumps
const setMarkers = StateEffect.define();
const setActiveLine = StateEffect.define();

// State field to hold decorations
const markerField = StateField.define({
  create() { return Decoration.none; },
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setMarkers)) {
        return e.value;
      }
    }
    return decorations;
  },
  provide: f => EditorView.decorations.from(f)
});

const activeLineField = StateField.define({
  create() { return Decoration.none; },
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setActiveLine)) {
        return e.value;
      }
    }
    return decorations;
  },
  provide: f => EditorView.decorations.from(f)
});

export function CodeEditor({ value, onChange, result, activeLine }) {
  const containerRef = useRef(null);
  const viewRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChange?.(update.state.doc.toString());
      }
    });

    const state = EditorState.create({
      doc: value || '',
      extensions: [
        basicSetup,
        sql({ dialect: PLSQL }),
        oneDark,
        markerField,
        activeLineField,
        updateListener,
        EditorView.theme({
          '&': {
            height: '100%',
            fontSize: '13px',
            fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
          },
          '.cm-scroller': { overflow: 'auto' },
          '.cm-content': { padding: '12px 0' },
          '.cm-gutters': {
            backgroundColor: '#12151e',
            borderRight: '1px solid #1e2435',
            color: '#4a5568',
          },
          '.cm-activeLine': { backgroundColor: '#1a1f2e' },
          '.cm-activeLineGutter': { backgroundColor: '#1a1f2e' },
          '.cm-marker-smell': { backgroundColor: '#451a1a' },
          '.cm-marker-pattern': { backgroundColor: '#1a2e45' },
          '.cm-active-jump': { backgroundColor: '#2d3748', borderLeft: '3px solid #60a5fa' }
        }),
        EditorView.lineWrapping,
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => view.destroy();
  }, []); // mount once

  // 외부 value 동기화
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value && value !== undefined) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
    }
  }, [value]);

  // result (패턴/스멜) 마커 업데이트
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !result || !result.objects) {
      view?.dispatch({ effects: setMarkers.of(Decoration.none) });
      return;
    }

    const decos = [];
    const doc = view.state.doc;
    const linesCount = doc.lines;

    for (const obj of result.objects) {
      // 스멜 마커
      for (const smell of (obj.smells || [])) {
        if (smell.line && smell.line <= linesCount) {
          const linePos = doc.line(smell.line).from;
          decos.push(Decoration.line({ class: 'cm-marker-smell' }).range(linePos));
        }
      }
      // 패턴 마커
      for (const pat of (obj.patterns || [])) {
        if (pat.line && pat.line <= linesCount) {
          const linePos = doc.line(pat.line).from;
          decos.push(Decoration.line({ class: 'cm-marker-pattern' }).range(linePos));
        }
      }
    }

    decos.sort((a, b) => a.from - b.from);
    view.dispatch({ effects: setMarkers.of(Decoration.set(decos)) });
  }, [result]);

  // activeLine 스크롤 및 하이라이트
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeLine) {
      view?.dispatch({ effects: setActiveLine.of(Decoration.none) });
      return;
    }

    const doc = view.state.doc;
    if (activeLine <= doc.lines) {
      const linePos = doc.line(activeLine).from;
      view.dispatch({
        effects: [
          setActiveLine.of(Decoration.set([
            Decoration.line({ class: 'cm-active-jump' }).range(linePos)
          ])),
          EditorView.scrollIntoView(linePos, { y: 'center' })
        ]
      });
    }
  }, [activeLine]);

  return (
    <div className="editor-wrapper">
      <div className="editor-toolbar">
        <span className="editor-toolbar__label">PL/SQL 에디터</span>
        <span className="editor-toolbar__hint">결과 패널에서 라인 번호를 클릭하면 코드로 이동합니다.</span>
      </div>
      <div ref={containerRef} className="editor-container" />
    </div>
  );
}
