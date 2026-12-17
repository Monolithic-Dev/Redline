import { useState } from 'react';
import type { Change } from '../../../../src/core/types';
import { panelApi } from '../api';
import type { ErrorState } from './ErrorBanner';
import { Button } from './ui';

type ComposerMode = 'replace_text' | 'append_markdown' | 'summary' | 'label';

export function ProposalComposer({
  issueKey,
  currentSummary,
  busy,
  onStartBusy,
  onStopBusy,
  onProposed,
  onError,
  onCancel,
}: {
  issueKey: string;
  currentSummary: string;
  busy: boolean;
  onStartBusy: () => void;
  onStopBusy: () => void;
  onProposed: (changesetId: string) => void;
  onError: (err: ErrorState | null) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<ComposerMode>('append_markdown');
  const [rationale, setRationale] = useState('');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [valueText, setValueText] = useState('');
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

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
      };
    } else if (mode === 'append_markdown') {
      if (!markdown.trim()) {
        setValidationMsg('Enter Markdown content to append to the issue description.');
        return;
      }
      change = {
        field: 'description',
        op: 'insert_block_after',
        position: 'end',
        markdown: markdown.trim(),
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
        Nothing changes in Jira yet — Redline computes the structural diff, risk tier, and plain-text loss check for review.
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
            <option value="append_markdown">Append Markdown section to description</option>
            <option value="replace_text">Replace exact phrase in description</option>
            <option value="summary">Update issue summary</option>
            <option value="label">Add label</option>
          </select>
        </div>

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
              Markdown to append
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
                placeholder="Copy exact phrase from issue description"
                value={findText}
                disabled={busy}
                onChange={(e) => setFindText(e.target.value)}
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
