import { useState } from 'react';
import type { DiffBlock, DiffLine, FieldDiff, Segment } from '../../../../src/core/types';

function SegmentsView({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.t === 'del') {
          return (
            <del key={idx} className="rl-diff__del">
              {seg.s}
            </del>
          );
        }
        if (seg.t === 'ins') {
          return (
            <ins key={idx} className="rl-diff__add">
              {seg.s}
            </ins>
          );
        }
        return <span key={idx}>{seg.s}</span>;
      })}
    </>
  );
}

function DiffLineView({ line }: { line: DiffLine }) {
  if (line.segments && line.segments.length > 0) {
    return (
      <p className="rl-diff__body">
        <SegmentsView segments={line.segments} />
      </p>
    );
  }
  if (line.op === 'del') {
    return (
      <p className="rl-diff__body">
        <del className="rl-diff__del">{line.before ?? ''}</del>
      </p>
    );
  }
  if (line.op === 'ins') {
    return (
      <p className="rl-diff__body">
        <ins className="rl-diff__add">{line.after ?? ''}</ins>
      </p>
    );
  }
  if (line.op === 'mod') {
    return (
      <div className="rl-diff__body">
        {line.before !== undefined && (
          <div>
            <del className="rl-diff__del">{line.before}</del>
          </div>
        )}
        {line.after !== undefined && (
          <div>
            <ins className="rl-diff__add">{line.after}</ins>
          </div>
        )}
      </div>
    );
  }
  return <p className="rl-diff__body">{line.after ?? line.before ?? ''}</p>;
}

function SplitSideLines({ lines, side }: { lines: DiffLine[]; side: 'before' | 'after' }) {
  const rendered = lines.map((line, idx) => {
    if (side === 'before' && line.op === 'ins') return null;
    if (side === 'after' && line.op === 'del') return null;

    if (line.segments && line.segments.length > 0) {
      const relevant = line.segments.filter((s) => (side === 'before' ? s.t !== 'ins' : s.t !== 'del'));
      if (relevant.length === 0) return null;
      return (
        <div key={idx}>
          {relevant.map((seg, sIdx) => {
            if (side === 'before' && seg.t === 'del') {
              return (
                <del key={sIdx} className="rl-diff__del">
                  {seg.s}
                </del>
              );
            }
            if (side === 'after' && seg.t === 'ins') {
              return (
                <ins key={sIdx} className="rl-diff__add">
                  {seg.s}
                </ins>
              );
            }
            return <span key={sIdx}>{seg.s}</span>;
          })}
        </div>
      );
    }

    if (side === 'before') {
      const txt = line.before ?? (line.op === 'eq' ? line.after : undefined);
      if (!txt) return null;
      return (
        <div key={idx}>
          {line.op === 'eq' ? <span>{txt}</span> : <del className="rl-diff__del">{txt}</del>}
        </div>
      );
    }

    const txt = line.after ?? line.before;
    if (!txt) return null;
    return (
      <div key={idx}>
        {line.op === 'eq' ? <span>{txt}</span> : <ins className="rl-diff__add">{txt}</ins>}
      </div>
    );
  }).filter(Boolean);

  if (rendered.length === 0) {
    return (
      <span className="rl-diff__context">
        {side === 'before' ? '(empty)' : '(deleted)'}
      </span>
    );
  }
  return <>{rendered}</>;
}

function DescriptionBlockView({
  block,
  mode,
}: {
  block: DiffBlock;
  mode: 'inline' | 'split';
}) {
  if (block.kind === 'unchanged') {
    return (
      <div className="rl-diff__context">
        {block.count} {block.count === 1 ? 'unchanged block' : 'unchanged blocks'}
        {block.preview ? ` — ${block.preview}` : ''}
      </div>
    );
  }

  if (mode === 'split') {
    return (
      <div className="rl-diff__block rl-diff-split" tabIndex={-1} data-testid="diff-block-item">
        <div className="rl-diff-split__col">
          <div className="rl-diff-split__label">Before</div>
          <div className="rl-diff__body">
            <SplitSideLines lines={block.lines} side="before" />
          </div>
        </div>
        <div className="rl-diff-split__col">
          <div className="rl-diff-split__label">After (Proposed)</div>
          <div className="rl-diff__body">
            <SplitSideLines lines={block.lines} side="after" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rl-diff__block" tabIndex={-1} data-testid="diff-block-item">
      {block.lines.map((line, i) => (
        <DiffLineView key={i} line={line} />
      ))}
    </div>
  );
}

export function DiffView({
  diff,
  testId = 'detail-diff',
}: {
  diff: FieldDiff[];
  testId?: string;
}) {
  const [mode, setMode] = useState<'inline' | 'split'>('inline');

  if (diff.length === 0) {
    return (
      <div className="rl-diff" data-testid={testId}>
        <span className="rl-diff__context">No visible field changes.</span>
      </div>
    );
  }

  const hasDescriptionDiff = diff.some((entry) => entry.field === 'description');

  return (
    <div className="rl-diff" data-testid={testId} data-mode={mode}>
      {hasDescriptionDiff && (
        <div className="rl-diff-header">
          <span className="rl-field-help">Review view</span>
          <div className="rl-segmented" data-testid="diff-mode-toggle" role="group" aria-label="Diff view layout">
            <button
              type="button"
              className="rl-segmented__btn"
              aria-pressed={mode === 'inline'}
              data-testid="btn-diff-inline"
              onClick={() => setMode('inline')}
            >
              Inline
            </button>
            <button
              type="button"
              className="rl-segmented__btn"
              aria-pressed={mode === 'split'}
              data-testid="btn-diff-split"
              onClick={() => setMode('split')}
            >
              Side-by-side
            </button>
          </div>
        </div>
      )}

      {diff.map((entry, index) => {
        if (entry.field === 'description') {
          return (
            <div key={`${entry.field}-${index}`}>
              <h3 className="rl-diff__section-title">Description</h3>
              {(entry.blocks ?? []).map((block, bIdx) => (
                <DescriptionBlockView key={bIdx} block={block} mode={mode} />
              ))}
            </div>
          );
        }

        if (entry.field === 'summary') {
          return (
            <div key={`${entry.field}-${index}`} className="rl-field-diff rl-diff__block" tabIndex={-1} data-testid="diff-block-item">
              <span className="rl-field-diff__label">Title</span>
              <div className="rl-diff__body">
                {entry.segments && entry.segments.length > 0 ? (
                  <SegmentsView segments={entry.segments} />
                ) : (
                  <>
                    {entry.before !== undefined && (
                      <del className="rl-diff__del">{entry.before}</del>
                    )}{' '}
                    {entry.after !== undefined && (
                      <ins className="rl-diff__add">{entry.after}</ins>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        }

        if (entry.field === 'labels') {
          return (
            <div key={`${entry.field}-${index}`} className="rl-field-diff rl-diff__block" tabIndex={-1} data-testid="diff-block-item">
              <span className="rl-field-diff__label">Labels</span>
              <div className="rl-actions">
                {(entry.added ?? []).map((lbl) => (
                  <ins key={`add-${lbl}`} className="rl-diff__add">
                    + {lbl}
                  </ins>
                ))}
                {(entry.removed ?? []).map((lbl) => (
                  <del key={`rem-${lbl}`} className="rl-diff__del">
                    - {lbl}
                  </del>
                ))}
              </div>
            </div>
          );
        }

        return (
          <div key={`${entry.field}-${index}`} className="rl-field-diff rl-diff__block" tabIndex={-1} data-testid="diff-block-item">
            <span className="rl-field-diff__label">Priority</span>
            <span>
              <del className="rl-diff__del">{entry.before ?? 'None'}</del> →{' '}
              <ins className="rl-diff__add">{entry.after ?? 'None'}</ins>
            </span>
          </div>
        );
      })}
    </div>
  );
}
