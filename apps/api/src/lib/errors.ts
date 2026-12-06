import { Request, Response, NextFunction } from 'express';
export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
 const status = err instanceof HttpError ? err.status : 500;
 if (status === 500) console.error(err);
 res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message, requestId: res.getHeader('x-request-id') });
}
