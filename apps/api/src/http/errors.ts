/**
 * Errors always say what to do next in plain words (MASTER_PROMPT Section 9).
 * Never put patient data in a message: messages can reach logs and problem reports.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint: string;
  readonly details: unknown;

  constructor(status: number, code: string, hint: string, details?: unknown) {
    super(code);
    this.status = status;
    this.code = code;
    this.hint = hint;
    this.details = details;
  }
}

export const errors = {
  unauthenticated: () =>
    new AppError(
      401,
      'UNAUTHENTICATED',
      'Your session has ended. Enter your staff code and PIN again.',
    ),
  forbidden: () =>
    new AppError(
      403,
      'FORBIDDEN',
      'Your role cannot do this. Ask the duty in-charge or an administrator.',
    ),
  strongAuthRequired: () =>
    new AppError(
      403,
      'PASSWORD_LOGIN_REQUIRED',
      'This screen needs a full password login, not a PIN.',
    ),
  deviceRequired: () =>
    new AppError(
      401,
      'DEVICE_NOT_REGISTERED',
      'This device is not registered. Ask IT to register it.',
    ),
  notFound: (what = 'Record') =>
    new AppError(404, 'NOT_FOUND', `${what} not found. Check the number and try again.`),
  validation: (details: unknown) =>
    new AppError(
      400,
      'INVALID_INPUT',
      'Some fields are missing or wrong. Correct them and try again.',
      details,
    ),
  conflict: (code: string, hint: string) => new AppError(409, code, hint),
};
