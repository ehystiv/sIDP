import { ArgumentsHost, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'POST',
        originalUrl: '/api/roles',
        headers: { 'x-request-id': 'req-1' },
      }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;

  beforeAll(() => {
    // Silence the error log for the 500 case.
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.clearAllMocks());

  it('keeps the status and message of HTTP exceptions', () => {
    filter.catch(new NotFoundException('Role not found'), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 404,
        message: 'Role not found',
        path: '/api/roles',
        requestId: 'req-1',
      }),
    );
  });

  it('maps a unique violation to 409 Conflict', () => {
    const error = new QueryFailedError('INSERT ...', [], {
      code: '23505',
    } as unknown as Error);

    filter.catch(error, host);

    expect(status).toHaveBeenCalledWith(409);
  });

  it('hides unknown errors behind a generic 500', () => {
    filter.catch(new Error('secret detail'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Internal server error' }),
    );
  });
});
