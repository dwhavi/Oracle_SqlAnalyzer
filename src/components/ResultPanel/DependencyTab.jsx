import React, { useEffect, useRef } from 'react';
import { DataTable } from '../shared/index.jsx';

export function DependencyTab({ result }) {
  if (!result || !result.objects || result.objects.length === 0) {
    return <div className="empty-state">분석 결과가 없습니다.</div>;
  }

  // 전체 테이블 매트릭스 합산
  const allRows = [];
  for (const obj of result.objects) {
    if (obj.tableMatrix && obj.tableMatrix.length > 0) {
      for (const row of obj.tableMatrix) {
        allRows.push({ object: obj.name, ...row });
      }
    }
    // 서브프로그램
    for (const sub of (obj.subPrograms || [])) {
      if (sub.tableMatrix && sub.tableMatrix.length > 0) {
        for (const row of sub.tableMatrix) {
          allRows.push({ object: sub.name, ...row });
        }
      }
    }
  }

  // 프로시저 호출 관계
  const calls = [];
  for (const obj of result.objects) {
    for (const call of (obj.calls || [])) {
      calls.push({ from: obj.name, to: call.name, line: call.line });
    }
  }

  return (
    <div className="tab-content dependency-tab">
      <section className="dep-section">
        <h3 className="dep-section__title">📊 테이블 접근 매트릭스</h3>
        {allRows.length === 0 ? (
          <div className="empty-state">DML 작업이 감지되지 않았습니다.</div>
        ) : (
          <DataTable
            columns={[
              { key: 'object', label: '오브젝트' },
              { key: 'table', label: '테이블' },
              { key: 'selectIcon', label: 'SELECT' },
              { key: 'insertIcon', label: 'INSERT' },
              { key: 'updateIcon', label: 'UPDATE' },
              { key: 'deleteIcon', label: 'DELETE' },
              { key: 'mergeIcon', label: 'MERGE' },
            ]}
            rows={allRows.map(r => ({
              ...r,
              selectIcon: r.SELECT ? '✅' : '',
              insertIcon: r.INSERT ? '✅' : '',
              updateIcon: r.UPDATE ? '✅' : '',
              deleteIcon: r.DELETE ? '✅' : '',
              mergeIcon: r.MERGE ? '✅' : '',
            }))}
          />
        )}
      </section>

      {calls.length > 0 && (
        <section className="dep-section">
          <h3 className="dep-section__title">🔗 프로시저 호출 관계</h3>
          <DataTable
            columns={[
              { key: 'from', label: '호출자' },
              { key: 'to', label: '피호출자' },
              { key: 'line', label: '라인' },
            ]}
            rows={calls}
          />
        </section>
      )}

      {/* D3 그래프 */}
      {(allRows.length > 0 || calls.length > 0) && (
        <section className="dep-section">
          <h3 className="dep-section__title">🕸️ 의존성 그래프</h3>
          <DependencyGraph objects={result.objects} allRows={allRows} calls={calls} />
        </section>
      )}
    </div>
  );
}

function DependencyGraph({ objects, allRows, calls }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || (allRows.length === 0 && (!calls || calls.length === 0))) return;

    import('d3-selection').then(({ select }) => {
      Promise.all([
        import('d3-force'),
        import('d3-zoom'),
        import('d3-drag')
      ]).then(([{ forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide }, { zoom }, { drag }]) => {

        const svg = select(svgRef.current);
        svg.selectAll('*').remove();

        const width = svgRef.current.clientWidth || 600;
        const height = 320;

        // 노드 & 링크 구성
        const nodeMap = new Map();
        const links = [];

        // 테이블 매트릭스 노드/링크
        for (const row of allRows) {
          if (!nodeMap.has(row.object)) nodeMap.set(row.object, { id: row.object, kind: 'proc' });
          if (!nodeMap.has(row.table)) nodeMap.set(row.table, { id: row.table, kind: 'table' });
          links.push({ source: row.object, target: row.table, type: 'access' });
        }

        // 프로시저 호출 노드/링크 (Cross-object calls)
        if (calls) {
          for (const call of calls) {
            if (!nodeMap.has(call.from)) nodeMap.set(call.from, { id: call.from, kind: 'proc' });
            if (!nodeMap.has(call.to)) nodeMap.set(call.to, { id: call.to, kind: 'proc' }); // Called proc might not be analyzed, assume proc
            links.push({ source: call.from, target: call.to, type: 'call' });
          }
        }

        const nodes = Array.from(nodeMap.values());

        const sim = forceSimulation(nodes)
          .force('link', forceLink(links).id(d => d.id).distance(100))
          .force('charge', forceManyBody().strength(-300))
          .force('center', forceCenter(width / 2, height / 2))
          .force('collide', forceCollide(40));

        svg.attr('viewBox', `0 0 ${width} ${height}`);

        // Zoom 래퍼 생성
        const g = svg.append('g');

        // Zoom 이벤트
        const zoomBehavior = zoom()
          .scaleExtent([0.3, 3])
          .on('zoom', (event) => {
            g.attr('transform', event.transform);
          });
        svg.call(zoomBehavior);

        // Arrow marker for table access
        svg.append('defs').append('marker')
          .attr('id', 'arrow')
          .attr('viewBox', '0 -4 8 8')
          .attr('refX', 20).attr('refY', 0)
          .attr('markerWidth', 6).attr('markerHeight', 6)
          .attr('orient', 'auto')
          .append('path').attr('d', 'M0,-4L8,0L0,4').attr('fill', '#4a9eff60');

        // Arrow marker for proc call
        svg.append('defs').append('marker')
          .attr('id', 'arrow-call')
          .attr('viewBox', '0 -4 8 8')
          .attr('refX', 20).attr('refY', 0)
          .attr('markerWidth', 6).attr('markerHeight', 6)
          .attr('orient', 'auto')
          .append('path').attr('d', 'M0,-4L8,0L0,4').attr('fill', '#f59e0b80');

        const link = g.append('g').selectAll('line')
          .data(links).join('line')
          .attr('stroke', d => d.type === 'call' ? '#f59e0b40' : '#4a9eff40')
          .attr('stroke-width', d => d.type === 'call' ? 2 : 1.5)
          .attr('stroke-dasharray', d => d.type === 'call' ? '4,4' : 'none')
          .attr('marker-end', d => d.type === 'call' ? 'url(#arrow-call)' : 'url(#arrow)');

        // 드래그 이벤트
        const dragBehavior = drag()
          .on('start', (event, d) => {
            if (!event.active) sim.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on('drag', (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on('end', (event, d) => {
            if (!event.active) sim.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          });

        const node = g.append('g').selectAll('g')
          .data(nodes).join('g')
          .attr('cursor', 'pointer')
          .call(dragBehavior);

        node.append('circle')
          .attr('r', d => d.kind === 'table' ? 22 : 26)
          .attr('fill', d => d.kind === 'table' ? '#1e3a5f' : '#2d1b69')
          .attr('stroke', d => d.kind === 'table' ? '#4a9eff' : '#8b5cf6')
          .attr('stroke-width', 2);

        node.append('text')
          .text(d => d.id.length > 12 ? d.id.slice(0, 11) + '…' : d.id)
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'middle')
          .attr('fill', '#e2e8f0')
          .attr('font-size', '10px')
          .attr('font-family', 'Inter, sans-serif');

        // Tooltip
        node.append('title').text(d => d.id);

        sim.on('tick', () => {
          link
            .attr('x1', d => d.source.x).attr('y1', d => d.source.y)
            .attr('x2', d => d.target.x).attr('y2', d => d.target.y);
          node.attr('transform', d => `translate(${d.x},${d.y})`);
        });
      });
    });
  }, [allRows, calls]);

  return (
    <div className="graph-wrapper">
      <div className="graph-legend">
        <span className="legend-item legend-item--proc">■ 프로시저/함수</span>
        <span className="legend-item legend-item--table">■ 테이블</span>
        <span className="legend-item" style={{ color: '#f59e0b' }}>⇢ 호출 관계</span>
        <span className="legend-item" style={{ marginLeft: 'auto', fontSize: '12px', color: '#64748b' }}>마우스 휠(확대/축소) 및 드래그 지원</span>
      </div>
      <svg ref={svgRef} className="dependency-svg" />
    </div>
  );
}
