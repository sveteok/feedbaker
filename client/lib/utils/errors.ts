import axios from "axios";

export function getAxiosErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return err.response?.data?.error || err.message || "Unexpected error";
  }
  return "Unexpected error";
}

export class ApiRequestError extends Error {
  readonly status?: number;

  constructor(error: unknown) {
    super(getAxiosErrorMessage(error));
    this.status = axios.isAxiosError(error) ? error.response?.status : undefined;
  }
}
