import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const requestId = request.headers['x-request-id'] as string;
    const start = Date.now();

    const log = (status: number) =>
      this.logger.log(
        `${request.method} ${request.originalUrl} ${status} ${Date.now() - start}ms [${requestId}]`,
      );

    // Log failed requests too: before, only successful ones were logged.
    return next.handle().pipe(
      tap({
        next: () => log(response.statusCode),
        error: (err: unknown) =>
          log(err instanceof HttpException ? err.getStatus() : 500),
      }),
    );
  }
}
