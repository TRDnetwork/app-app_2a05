import pino from 'pino';
import { Request, Response, NextFunction } from 'express';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  formatters: {
    level(label) {
      return { level: label };
    },
  },
  timestamp: () => `,"time":"${new Date().toISOString()}"`,
  mixin() {
    return { app: 'shiftpilot', env: process.env.NODE_ENV || 'development' };
  },
});

// Request logging middleware
export const requestLogger = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const startTime = Date.now();
  const correlationId = generateCorrelationId();

  (req as any).correlationId = correlationId;

  res.on('finish', () => {
    const responseTime = Date.now() - startTime;
    const logLevel = responseTime > 2000 ? 'warn' : 'info';

    logger[logLevel]({
      message: `${req.method} ${req.path} ${res.statusCode}`,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      responseTime,
      userId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      correlationId,
    });

    // Log slow queries
    if (responseTime > 500 && req.method === 'GET' && req.path.includes('/api/shifts')) {
      logger.warn({
        message: 'Slow query detected',
        path: req.path,
        query: req.query,
        responseTime,
        correlationId,
      });
    }
  });

  next();
};

function generateCorrelationId(): string {
  return `corr-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export { logger };