import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch(NotFoundException)
export class NotFoundExceptionFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const raw = exception.getResponse();
    const rawMsg =
      typeof raw === 'object' && raw !== null && 'message' in raw
        ? String((raw as { message: unknown }).message)
        : exception.message;

    const message = rawMsg.startsWith('Cannot ')
      ? 'API endpoint not found'
      : rawMsg;

    res.status(404).json({
      statusCode: 404,
      error: 'Not Found',
      message,
      path: req.originalUrl,
    });
  }
}
