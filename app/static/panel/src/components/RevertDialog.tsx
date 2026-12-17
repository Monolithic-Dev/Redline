import { useEffect, useRef, useState } from 'react';
import type { ChangesetView } from '../../../../src/core/api';
import { DiffView } from './DiffView';
import { Button, Lozenge, SectionMessage } from './ui';

type RevertResolutionChoice = 'keep-current' | 'force-revert';

export function RevertDialog({
  changesetId,
  preview,
  opLabels,
  busy,
  onConfirm,
  onCancel,
}: {
  changesetId: string;
  preview: NonNullable<ChangesetView['revertPreview']>;
  opLabels: string[];
  busy: boolean;
  onConfirm: (resolutions: Record<string, RevertResolutionChoice>) => void;
  onCancel: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [resolutions, setResolutions] = useState<Record<string, RevertResolutionChoice>>(() => {
    const initial: Record<string, RevertResolutionChoice> = {};
    for (const p of preview.patchStates) {
      if (p.state === 'conflict') {
        initial[`description:${p.index}`] = 'keep-current';
      }
    }
    return initial;
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  const conflicts = preview.patchStates.filter((p) => p.state === 'conflict');

  return (
    <section
      className="rl-modal-inline"
      role="dialog"
      aria-modal="false"
      aria-labelledby={`revert-title-${changesetId}`}
      data-testid="revert-dialog"
    >
      <h2 ref={headingRef} id={`revert-title-${changesetId}`} tabIndex={-1}>
        Undo this merge?
      </h2>
      <p>
        Review what will change when Redline undoes this merge. Choose how to handle any parts
        that were edited afterwards.
      </p>

      <DiffView diff={preview.diff} testId="revert-diff" />

      {conflicts.length > 0 && (
        <div className="rl-list">
          <SectionMessage appearance="warning" title="Later edits detected">
            Choose what to keep for each conflicting part.
          </SectionMessage>
          {preview.patchStates.map((p) => {
            const label = opLabels[p.index] ?? `Part ${p.index + 1}`;
            if (p.state === 'already-reverted') {
              return (
                <div key={p.index} className="rl-conflict-item">
                  <div className="rl-actions">
                    <Lozenge appearance="default">Already undone</Lozenge>
                    <span>{label}</span>
                  </div>
                </div>
              );
            }
            if (p.state !== 'conflict') return null;

            const resKey = `description:${p.index}`;
            const choice = resolutions[resKey] ?? 'keep-current';
            return (
              <div key={p.index} className="rl-conflict-item">
                <div className="rl-actions">
                  <Lozenge appearance="removed">Changed since merge</Lozenge>
                  <strong>{label}</strong>
                </div>
                <label>
                  <span>Resolution for part {p.index + 1}</span>
                  <select
                    className="rl-select"
                    data-testid={`revert-resolution-${p.index}`}
                    value={choice}
                    disabled={busy}
                    onChange={(e) =>
                      setResolutions((prev) => ({
                        ...prev,
                        [resKey]: e.target.value as RevertResolutionChoice,
                      }))
                    }
                  >
                    <option value="keep-current">Keep the later edit (skip)</option>
                    <option value="force-revert">Undo to before the merge</option>
                  </select>
                </label>
              </div>
            );
          })}
        </div>
      )}

      <div className="rl-actions">
        <Button
          variant="danger"
          testId="btn-revert-confirm"
          disabled={busy}
          onClick={() => onConfirm(resolutions)}
        >
          {busy ? 'Undoing…' : 'Confirm undo'}
        </Button>
        <Button
          variant="secondary"
          testId="btn-revert-cancel"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </section>
  );
}
