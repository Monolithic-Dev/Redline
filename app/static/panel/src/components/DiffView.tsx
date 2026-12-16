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

function DescriptionBlockView({ block }: { block: DiffBlock }) {
  if (block.kind === 'unchanged') {
    return (
      <div className="rl-diff__context">
        {block.count} {block.count === 1 ? 'unchanged block' : 'unchanged blocks'}
        {block.preview ? ` — ${block.preview}` : ''}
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
  if (diff.length === 0) {
    return (
      <div className="rl-diff" data-testid={testId}>
        <span className="rl-diff__context">No visible field changes.</span>
      </div>
    );
  }

  return (
    <div className="rl-diff" data-testid={testId}>
      {diff.map((entry, index) => {
        if (entry.field === 'description') {
          return (
            <div key={`${entry.field}-${index}`}>
              <h3 className="rl-diff__section-title">Description</h3>
              {(entry.blocks ?? []).map((block, bIdx) => (
                <DescriptionBlockView key={bIdx} block={block} />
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
