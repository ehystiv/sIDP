import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateUserDto } from './create-user.dto';

const validate = (input: Record<string, unknown>) =>
  validateSync(plainToInstance(CreateUserDto, input)).map((e) => e.property);

describe('CreateUserDto', () => {
  const valid = { name: 'John', username: 'johndoe', password: 'Str0ng!Pass' };

  it('accepts a valid payload', () => {
    expect(validate(valid)).toEqual([]);
  });

  it('rejects an empty username and name', () => {
    expect(validate({ ...valid, username: '', name: '' })).toEqual(
      expect.arrayContaining(['username', 'name']),
    );
  });

  it('rejects an overlong password', () => {
    expect(validate({ ...valid, password: `Aa1!${'x'.repeat(200)}` })).toEqual([
      'password',
    ]);
  });
});

describe('CreateUserDto username', () => {
  it('is trimmed and lowercased', () => {
    const dto = plainToInstance(CreateUserDto, {
      name: 'John',
      username: '  JohnDoe ',
      password: 'Str0ng!Pass',
    });

    expect(dto.username).toBe('johndoe');
  });
});
