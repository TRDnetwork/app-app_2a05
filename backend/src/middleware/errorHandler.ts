import { Request, Response, NextFunction } from 'express';
import * as Sentry from '@sentry/node';
import { logger } from '../utils/logger';

export const errorHandler = (
  err: Error & { status?: number },
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const statusCode = err.status || 500;
  const message = statusCode === 500 ? 'Internal Server Error' : err.message;

  // Log error with correlation ID
  logger.error({
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    statusCode,
    userId: (req as any).user?.id,
    correlationId: (req as any).correlationId,
  });

  // Capture in Sentry
  Sentry.captureException(err, {
    extra: {
      url: req.url,
      method: req.method,
      body: req.body,
      query: req.query,
      params: req.params,
      userId: (req as any).user?.id,
      correlationId: (req as any).correlationId,
    },
  });

  res.status(statusCode).json({
    error: message,
    correlationId: (req as any).correlationId,
    timestamp: new Date().toISOString(),
  });
};