import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import { Page } from '../../persistence/page';

/**
 * For a controller whose list is paginated: when it returns a `Page`, the answer is its items and `X-Total-Count` has the total, the
 * header the portal reads for its tables. Whatever else a route returns goes through as it is.
 */
@Injectable()
export class PageHeaderInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        return next.handle().pipe(
            map((result: unknown) => {
                if (!(result instanceof Page)) {
                    return result;
                }
                context.switchToHttp().getResponse<Response>().setHeader('X-Total-Count', String(result.total));
                return result.items;
            })
        );
    }
}
