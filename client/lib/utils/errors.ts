import axios from "axios";

export function getAxiosErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return err.response?.data?.error || err.message || "Unexpected error";
  }
  return err instanceof Error ? err.message : "Unexpected error";
}

export class ApiRequestError extends Error {
  readonly status?: number;

  constructor(error: unknown, status?: number) {
    super(getAxiosErrorMessage(error));
    this.status = status ?? (axios.isAxiosError(error) ? error.response?.status : undefined);
  }
}
