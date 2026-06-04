export type IMealApprovalPublisher = (
  meal: Record<string, unknown>,
) => Promise<void>;
