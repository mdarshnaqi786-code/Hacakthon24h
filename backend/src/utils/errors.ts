export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public meta?: Record<string, unknown>,
  ) { super(message) }
}

export const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', 'Valid authentication is required.')
export const forbidden = () => new ApiError(403, 'FORBIDDEN', 'This role cannot perform that action.')
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'Resource not found.')
