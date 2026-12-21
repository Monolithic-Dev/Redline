import { useState } from 'react';
import type { ReadBlock } from '../../../../src/core/api';
import type { Change } from '../../../../src/core/types';
import { panelApi } from '../api';
import type { ErrorState } from './ErrorBanner';
import { Button } from './ui';

type ComposerMode = 'replace_text' | 'append_markdown' | 'delete_block' | 'summary' | 'label';

function previewBlockLabel(block: ReadBlock): string {
  const firstLine =
    block.lines.find((l) => l.trim().length > 0)?.trim() ??
    (block.rows && block.rows[0] ? block.rows[0].join(' | ') : '') ??
    block.type;
  const trimmed = firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine;
  return `${block.ref} (${block.type}): ${trimmed}`;
}

export function ProposalComposer({
  issueKey,
  currentSummary,
  blocks,
  initialRationale,
  busy,
  onStartBusy,
  onStopBusy,
  onProposed,
  onError,
  onCancel,
}: {
  issueKey: string;
  currentSummary: string;
  blocks?: ReadBlock[];
  initialRationale?: string;
  busy: boolean;
  onStartBusy: () => void;
  onStopBusy: () => void;
  onProposed: (changesetId: string) => void;
  onError: (err: ErrorState | null) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<ComposerMode>('append_markdown');
  const [rationale, setRationale] = useState(initialRationale ?? '');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [targetBlockRef, setTargetBlockRef] = useState<string>('');
  const [afterBlockRef, setAfterBlockRef] = useState<string>('');
  const [markdown, setMarkdown] = useState('');
  const [valueText, setValueText] = useState('');
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  const issueBlocks = blocks ?? [];

  const handleSelectBlock = (b: ReadBlock) => {
    const firstNonEmpty = b.lines.find((l) => l.trim().length > 0)?.trim() ?? '';
    if (mode === 'replace_text') {
      setTargetBlockRef(b.ref);
      if (firstNonEmpty) {
        setFindText(firstNonEmpty);
        if (!replaceText) setReplaceText(firstNonEmpty);
      }
    } else if (mode === 'append_markdown') {
      setAfterBlockRef((prev) => (prev === b.ref ? '' : b.ref));
    } else if (mode === 'delete_block') {
      setTargetBlockRef(b.ref);
      if (firstNonEmpty) setFindText(firstNonEmpty);
    }
    setValidationMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRationale = rationale.trim();
    if (!cleanRationale) {
      setValidationMsg('Enter a short rationale explaining why this edit is proposed.');
      return;
    }

    let change: Change;
    if (mode === 'replace_text') {
      if (!findText.trim() || !replaceText.trim()) {
        setValidationMsg('Enter both the exact text to find and the replacement text.');
        return;
      }
      change = {
        field: 'description',
        op: 'replace_text',
        find: findText,
        replace: replaceText,
        ...(targetBlockRef ? { blockRef: targetBlockRef } : {}),
      };
    } else if (mode === 'append_markdown') {
      if (!markdown.trim()) {
        setValidationMsg('Enter Markdown content to insert into the issue description.');
        return;
      }
      change = afterBlockRef
        ? {
            field: 'description',
            op: 'insert_block_after',
            afterBlockRef,
            markdown: markdown.trim(),
          }
        : {
            field: 'description',
            op: 'insert_block_after',
            position: 'end',
            markdown: markdown.trim(),
          };
    } else if (mode === 'delete_block') {
      if (!targetBlockRef && !findText.trim()) {
        setValidationMsg('Select an AST block above or enter text matching the block to delete.');
        return;
      }
      change = {
        field: 'description',
        op: 'delete_block',
        ...(targetBlockRef ? { blockRef: targetBlockRef } : { blockText: findText.trim() }),
      };
    } else if (mode === 'summary') {
      if (!valueText.trim()) {
        setValidationMsg('Enter a new issue summary.');
        return;
      }
      change = {
        field: 'summary',
        op: 'set',
        value: valueText.trim(),
      };
    } else {
      const lbl = valueText.trim().replace(/\s+/g, '-');
      if (!lbl) {
        setValidationMsg('Enter a label name to add.');
        return;
      }
      change = {
        field: 'labels',
        op: 'add',
        value: lbl,
      };
    }

    setValidationMsg(null);
    onError(null);
    onStartBusy();
    const res = await panelApi.proposeFromPanel({
      issueKey,
      rationale: cleanRationale,
      changes: [change],
    });
    onStopBusy();

    if (!res.ok) {
      onError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: false,
      });
      return;
    }

    onProposed(res.data.changesetId);
  };

  return (
    <section
      className="rl-card"
      data-testid="proposal-composer"
      aria-label="Propose an edit for review"
    >
      <div className="rl-row-between">
        <strong>Propose an edit on {issueKey}</strong>
        <Button variant="link" testId="btn-composer-close" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      <p className="rl-field-help">
        Nothing changes in Jira yet — Redline computes the structural AST diff, risk tier, and plain-text loss check for review.
      </p>

      <form className="rl-composer" onSubmit={(e) => void handleSubmit(e)}>
        <div className="rl-composer__field">
          <label className="rl-composer__label" htmlFor="rl-composer-mode">
            Change type
          </label>
          <select
            id="rl-composer-mode"
            className="rl-select"
            data-testid="composer-mode"
            value={mode}
            disabled={busy}
            onChange={(e) => {
              const nextMode = e.target.value as ComposerMode;
              setMode(nextMode);
              setValidationMsg(null);
              if (nextMode === 'summary' && !valueText) {
                setValueText(currentSummary);
              }
            }}
          >
            <option value="append_markdown">Insert Markdown section in description</option>
            <option value="replace_text">Replace exact phrase in description</option>
            <option value="delete_block">Delete targeted block from description</option>
            <option value="summary">Update issue summary</option>
            <option value="label">Add label</option>
          </select>
        </div>

        {issueBlocks.length > 0 &&
          (mode === 'replace_text' || mode === 'append_markdown' || mode === 'delete_block') && (
            <div className="rl-composer__field">
              <span className="rl-composer__label">
                {mode === 'append_markdown'
                  ? `Insert position (${afterBlockRef ? `after ${afterBlockRef}` : 'end of description'}) — click a block to anchor`
                  : `Target AST block from ${issueKey}${targetBlockRef ? ` (${targetBlockRef})` : ''}`}
              </span>
              <div className="rl-block-chips" data-testid="composer-block-picker">
                {issueBlocks.slice(0, 10).map((b) => {
                  const selectedChip =
                    mode === 'append_markdown' ? afterBlockRef === b.ref : targetBlockRef === b.ref;
                  return (
                    <button
                      key={b.ref}
                      type="button"
                      className={`rl-block-chip${selectedChip ? ' rl-block-chip--active' : ''}`}
                      data-testid={`block-chip-${b.ref}`}
                      disabled={busy}
                      onClick={() => handleSelectBlock(b)}
                    >
                      {previewBlockLabel(b)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        <div className="rl-composer__field">
          <label className="rl-composer__label" htmlFor="rl-composer-rationale">
            Rationale
          </label>
          <input
            id="rl-composer-rationale"
            className="rl-input"
            data-testid="composer-rationale"
            type="text"
            placeholder="e.g. Add acceptance criteria before QA handoff"
            value={rationale}
            disabled={busy}
            onChange={(e) => setRationale(e.target.value)}
          />
        </div>

        {mode === 'append_markdown' && (
          <div className="rl-composer__field">
            <label className="rl-composer__label" htmlFor="rl-composer-markdown">
              Markdown to insert
            </label>
            <textarea
              id="rl-composer-markdown"
              className="rl-textarea"
              data-testid="composer-markdown"
              rows={3}
              placeholder="## QA checklist&#10;- Verify dark mode contrast"
              value={markdown}
              disabled={busy}
              onChange={(e) => setMarkdown(e.target.value)}
            />
          </div>
        )}

        {mode === 'replace_text' && (
          <>
            <div className="rl-composer__field">
              <label className="rl-composer__label" htmlFor="rl-composer-find">
                Exact text to replace
              </label>
              <input
                id="rl-composer-find"
                className="rl-input"
                data-testid="composer-find"
                type="text"
                placeholder="Click a block above or copy exact phrase"
                value={findText}
                disabled={busy}
                onChange={(e) => {
                  setFindText(e.target.value);
                  setTargetBlockRef('');
                }}
              />
            </div>
            <div className="rl-composer__field">
              <label className="rl-composer__label" htmlFor="rl-composer-replace">
                Replacement text
              </label>
              <input
                id="rl-composer-replace"
                className="rl-input"
                data-testid="composer-replace"
                type="text"
                placeholder="Updated wording"
                value={replaceText}
                disabled={busy}
                onChange={(e) => setReplaceText(e.target.value)}
              />
            </div>
          </>
        )}

        {mode === 'delete_block' && (
          <div className="rl-composer__field">
            <label className="rl-composer__label" htmlFor="rl-composer-find">
              Block text or AST ref
            </label>
            <input
              id="rl-composer-find"
              className="rl-input"
              data-testid="composer-find"
              type="text"
              placeholder="Select a block chip above or enter block text"
              value={targetBlockRef || findText}
              disabled={busy}
              onChange={(e) => {
                setTargetBlockRef('');
                setFindText(e.target.value);
              }}
            />
          </div>
        )}

        {(mode === 'summary' || mode === 'label') && (
          <div className="rl-composer__field">
            <label className="rl-composer__label" htmlFor="rl-composer-value">
              {mode === 'summary' ? 'Proposed summary' : 'Label to add'}
            </label>
            <input
              id="rl-composer-value"
              className="rl-input"
              data-testid="composer-value"
              type="text"
              placeholder={mode === 'summary' ? currentSummary : 'needs-review'}
              value={valueText}
              disabled={busy}
              onChange={(e) => setValueText(e.target.value)}
            />
          </div>
        )}

        {validationMsg && (
          <div className="rl-banner rl-banner--danger" role="alert" data-testid="composer-error">
            {validationMsg}
          </div>
        )}

        <div className="rl-actions">
          <Button variant="primary" type="submit" testId="btn-composer-submit" disabled={busy}>
            {busy ? 'Creating proposal…' : 'Submit proposal'}
          </Button>
        </div>
      </form>
    </section>
  );
}
