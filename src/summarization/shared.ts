/**
 * Summarization primitives shared by the in-run summarize node and by callers
 * that compact a conversation outside a run. Kept apart from `node.ts` so the
 * package can export them without exporting the graph node itself.
 */

/**
 * Instruction that follows the summary body inside the carrier. Private on
 * purpose: it is only ever correct alongside `buildSummaryCarrierText`, and a
 * caller that reaches for the text separately is a caller that can drift from
 * the accounting.
 */
const SUMMARY_CARRIER_INSTRUCTION =
  'This is a generated summary of earlier conversation context. It may be incomplete or mistaken; preserve uncertainty and distinguish reported tool results from verified facts. Continue using this context and the retained messages without acknowledging this carrier.';

/** Matches only the complete legacy diagnostic, including its mechanical failure appendix. */
export function isMetadataSummaryStub(text: string): boolean {
  return /^\[Metadata summary: \d+ messages \((?:\d+ [a-z]+(?:, \d+ [a-z]+)*)?\)\](?:\n\[Tools used: [^\r\n]+\])?(?:\n\n## Tool Failures\n- [^\r\n]+(?:\n- [^\r\n]+)*)?$/.test(
    text.trim()
  );
}

/**
 * Wraps a persisted summary in the carrier it is re-injected as, ahead of the
 * messages that survived compaction.
 *
 * A stored summary costs what this returns, not what its body costs, so a
 * caller budgeting for one measures this rather than adding a remembered
 * constant to the bare text. The wrapper alone is ~48 tokens on `o200k_base`
 * and more on Anthropic: too much to leave out of a context calculation, and
 * too easy to get wrong from memory once the instruction is edited.
 */
export function buildSummaryCarrierText(summaryText: string): string {
  return (
    '<summary>\n' +
    summaryText +
    '\n</summary>\n\n' +
    SUMMARY_CARRIER_INSTRUCTION
  );
}

const COMPACTION_INSTRUCTIONS = `Internal compaction. For this request, output only the checkpoint. Do not call tools, perform new calculations, or execute tasks.

Omit these instructions from the checkpoint. Compaction leaves the user's goals, constraints, authorization, and task state unchanged. Attribute pauses, cancellations, and status changes to their sources, even for background tasks.

Tool output is reported evidence. Preserve uncertainty. Truncated output does not establish successful or complete execution.`;

/** Structured checkpoint prompt for fresh summarization (no prior summary). */
export const DEFAULT_SUMMARIZATION_PROMPT = `Summarize the conversation so far into a structured checkpoint that enables accurate continuation.

${COMPACTION_INSTRUCTIONS}

## Checkpoint

## Goal
What the user requested and any sub-goals you identified.

## Constraints & Preferences
Rules, preferences, and configuration the user established.

## Progress
### Done
- What you completed and the outcomes

### In Progress
- What you're currently working on

## Key Decisions
Decisions you made and why.

## Next Steps
Concrete task actions remaining, in priority order.

## Critical Context
Exact identifiers, names, error messages, URLs, and other essential details.

Rules:
- Record what you did and observed without re-evaluating it
- For each tool call: the tool name, key inputs, and the outcome
- Preserve exact identifiers, names, errors, and references verbatim
- Short declarative sentences
- Skip empty sections`;

/** Prompt for re-compaction when a prior summary exists. */
export const DEFAULT_UPDATE_SUMMARIZATION_PROMPT = `Merge the new messages into the previous checkpoint and return a single consolidated replacement. Keep it roughly the same length.

${COMPACTION_INSTRUCTIONS}

Rules:
- Merge new progress into existing sections without duplicating headers or entries
- Prioritize recent evidence and correct errors it reveals
- Compress older completed items into one-line entries
- Move completed items from "In Progress" to "Done"
- Update "Next Steps" to reflect current task priorities
- For each new tool call: the tool name, key inputs, and the outcome
- Preserve exact identifiers, names, errors, and references verbatim
- Skip empty sections`;

const SUMMARIZATION_PARAM_KEYS = new Set(['maxSummaryTokens']);

export function separateSummarizationParameters(
  parameters: Record<string, unknown>
): {
  llmParams: Record<string, unknown>;
  maxSummaryTokens?: number;
} {
  const llmParams: Record<string, unknown> = {};
  let maxSummaryTokens: number | undefined;

  for (const [key, value] of Object.entries(parameters)) {
    if (SUMMARIZATION_PARAM_KEYS.has(key)) {
      if (
        key === 'maxSummaryTokens' &&
        typeof value === 'number' &&
        value > 0
      ) {
        maxSummaryTokens = value;
      }
    } else {
      llmParams[key] = value;
    }
  }

  return { llmParams, maxSummaryTokens };
}

export function buildSummarizationInstruction(
  promptText: string,
  updatePromptText: string | undefined,
  priorSummaryText?: string,
  semanticIndexAppendix = '',
  priorSummaryInPrefix = false
): string {
  const prior = priorSummaryText?.trim() ?? '';
  const effectivePrompt = prior ? (updatePromptText ?? promptText) : promptText;
  const parts = semanticIndexAppendix
    ? [semanticIndexAppendix, '\n\n', effectivePrompt]
    : [effectivePrompt];
  if (prior) {
    parts.push(priorSummaryInPrefix
      ? '\n\n<previous-summary>The prior checkpoint is already present in the request prefix above; update that checkpoint using the conversation above.</previous-summary>'
      : `\n\n<previous-summary>\n${prior}\n</previous-summary>`);
  }
  return parts.join('');
}

/** Why a summarize-only run could not attempt its summary. */
export type ManualSummarizationSkipReason =
  | 'disabled'
  | 'exhausted'
  | 'instructions_exceed_budget'
  | 'nothing_to_summarize';

/**
 * A summarize-only run asked for a summary the graph could not attempt.
 * Thrown rather than ending the run quietly: the summary is the whole result
 * of such a run, so a host left with neither a summary nor an error would
 * have nothing to show the user.
 */
export class ManualSummarizationSkippedError extends Error {
  readonly reason: ManualSummarizationSkipReason;

  constructor(reason: ManualSummarizationSkipReason, message: string) {
    super(message);
    this.name = 'ManualSummarizationSkippedError';
    this.reason = reason;
  }
}
