export const CODE_SCRATCH_GUIDANCE =
  'Prefer memory for single-call reads and processing. If disk is needed, use unique /tmp scratch (mktemp), consume it and clean it up in that call. Never hide files or change extensions to evade collection.';

export const CODE_INTERNAL_FILE_GUIDANCE =
  CODE_SCRATCH_GUIDANCE +
  ' Do not export prompts, receipts, bridge scripts or report copies for internal use. A callback completion notice is not a request for attachments. Read needed excerpts from the authorized original workspace rather than defaulting to base64 round-trips. Requested files and necessary deliverables are allowed; follow the tool/environment storage rules.';

export const ATTACHED_CODE_ARTIFACT_PATH_GUIDANCE =
  'Attached workspace: use `${LIBRECHAT_CODE_DATA_DIR:-/mnt/data}` for injected files and requested files or necessary output artifacts. Generated artifacts are automatically collected/displayed. This directory is execution-scoped, not cross-call storage; keep necessary durable project files in the authorized selected project/workspace.';
