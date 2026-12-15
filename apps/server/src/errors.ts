import type { ApiErrorCode } from "@unobash/contracts";

export class ApiProblem extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly recoverable = false,
    public readonly currentVersion?: number,
  ) {
    super(message);
    this.name = "ApiProblem";
  }
}
